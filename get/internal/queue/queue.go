package queue

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"sell-get/internal/edonkey"
	"sell-get/internal/fetch"
	"sell-get/internal/media"
	"sell-get/internal/torrent"
)

const (
	Queued  = "queued"
	Running = "running"
	Paused  = "paused"
	Done    = "done"
	Failed  = "failed"
	Waiting = "waiting"
)

type Job struct {
	ID      int64  `json:"id"`
	State   string `json:"state"`
	Trouble string `json:"trouble,omitempty"`
	Detail  string `json:"detail,omitempty"`
	Added   int64  `json:"added"`
	Ended   int64  `json:"ended,omitempty"`
	Tries   int    `json:"tries,omitempty"`
	due     time.Time
	fetch.File
}

type Settings struct {
	Proxy    string            `json:"proxy,omitempty"`
	GitHub   string            `json:"github,omitempty"`
	Hugging  string            `json:"hugging,omitempty"`
	Classify bool              `json:"classify,omitempty"`
	Look     string            `json:"look,omitempty"`
	Watch    bool              `json:"watch,omitempty"`
	Dir      string            `json:"dir"`
	Active   int               `json:"active"`
	Parts    int               `json:"parts"`
	Limit    int64             `json:"limit"`
	Words    map[string]string `json:"words,omitempty"`
	Torrent  torrent.Settings  `json:"torrent"`
}

var looks = []string{"", "map", "bars", "grid"}

func (s *Settings) mend() {
	if !slices.Contains(looks, s.Look) {
		s.Look = ""
	}
	if s.Active < 1 || s.Active > 10 {
		s.Active = 3
	}
	if s.Parts < 1 || s.Parts > 32 {
		s.Parts = 8
	}
	if !fetch.Endpoint(s.Proxy, true) {
		s.Proxy = ""
	}
	if !fetch.Endpoint(s.GitHub, false) {
		s.GitHub = ""
	}
	if !fetch.Endpoint(s.Hugging, false) {
		s.Hugging = ""
	}
	s.Limit = max(0, s.Limit)
	if !filepath.IsAbs(s.Dir) {
		s.Dir = ""
	}
	s.Torrent.Mend()
}

type saved struct {
	Next     int64    `json:"next"`
	Jobs     []Job    `json:"jobs"`
	Settings Settings `json:"settings"`
}

type worker interface {
	Run(ctx context.Context) error
	File() fetch.File
	Durable() fetch.File
}

func (q *Queue) drop(f fetch.File) {
	if f.Torrent != nil {
		torrent.Drop(q.torrents.Dir(), f)
		return
	}
	if f.Donkey != nil {
		q.donkey.Drop(f.Donkey.Hash)
		return
	}
	if f.Media != nil {
		media.Drop(f)
		return
	}
	f.Drop()
}

type running struct {
	task  worker
	stop  context.CancelFunc
	got   int64
	start int64
	rate  float64
}

type Queue struct {
	mu         sync.Mutex
	path       string
	fallback   string
	client     *http.Client
	bucket     *fetch.Bucket
	torrents   *torrent.Engine
	donkey     *edonkey.Engine
	lists      *torrent.Lists
	trackers   []string
	refreshing bool
	tune       fetch.Tuning
	next       int64
	jobs       []*Job
	live       map[int64]*running
	settings   Settings
	wg         sync.WaitGroup
	closing    bool
	saving     sync.Mutex
	saves      sync.WaitGroup
	unsaved    atomic.Bool
	erasing    map[int64]bool
	after      string
	due        time.Time
	Trash      func(paths []string) error
	Leave      func(how string)
	Again      time.Duration
	Grace      time.Duration
	Changed    func()
	Ended      func(job Job, words map[string]string)
}

var (
	ErrLink  = errors.New("link")
	ErrTwice = errors.New("twice")
	ErrDir   = errors.New("dir")
	ErrHash  = errors.New("hash")
	ErrNone  = errors.New("none")
	ErrVisit = errors.New("visit")
	ErrTrash = errors.New("trash")
	ErrKept  = errors.New("kept")
)

const (
	keepEnded = 500
	mostTries = 60
)

func Open(path, downloads string, tune fetch.Tuning) (*Queue, error) {
	q := &Queue{path: path, fallback: downloads, client: fetch.NewClient(), bucket: &fetch.Bucket{}, tune: tune, live: map[int64]*running{}, erasing: map[int64]bool{}, Again: time.Minute, Grace: time.Minute,
		Trash: func([]string) error { return ErrTrash }, Leave: func(string) {},
		Changed: func() {}, Ended: func(Job, map[string]string) {}}
	var s saved
	raw, err := os.ReadFile(path)
	if err == nil {
		if json.Unmarshal(raw, &s) != nil {
			if err := os.Rename(path, path+".damaged"); err != nil {
				return nil, err
			}
			s = saved{}
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	q.next, q.settings = s.Next, s.Settings
	q.settings.mend()
	q.client = fetch.ProxyClient(q.settings.Proxy)
	q.torrents = torrent.NewEngine(filepath.Join(filepath.Dir(path), "torrent"))
	_ = q.torrents.Configure(q.settings.Torrent.Config(q.settings.Limit, q.settings.Proxy))
	q.donkey = edonkey.NewEngine(filepath.Join(filepath.Dir(path), "edonkey"))
	q.donkey.Configure(q.donkeySettings())
	q.lists = &torrent.Lists{Dir: q.torrents.Dir(), Client: q.client}
	q.trackers = q.lists.Merged(q.settings.Torrent.Sources(), q.settings.Torrent.Trackers)
	for _, j := range s.Jobs {
		if j.State == Running || j.State == Waiting {
			j.State = Queued
		}
		q.next = max(q.next, j.ID)
		q.jobs = append(q.jobs, &j)
	}
	q.bucket.SetRate(q.settings.Limit)
	return q, nil
}

func Usable(dir string) bool {
	const write, enter = 2, 1
	return filepath.IsAbs(dir) && os.MkdirAll(dir, 0o755) == nil && syscall.Access(dir, write|enter) == nil
}

func (q *Queue) dir() string {
	if q.settings.Dir != "" {
		return q.settings.Dir
	}
	return q.fallback
}

func (q *Queue) find(id int64) *Job {
	i := slices.IndexFunc(q.jobs, func(j *Job) bool { return j.ID == id })
	if i < 0 {
		return nil
	}
	return q.jobs[i]
}

func (q *Queue) Start() {
	q.mu.Lock()
	q.fill()
	q.mu.Unlock()
	q.touched()
}

func (q *Queue) refreshTrackers() {
	sources := q.settings.Torrent.Sources()
	if q.refreshing || q.closing || len(sources) == 0 || !q.lists.Due(sources, time.Now()) {
		return
	}
	q.refreshing = true
	lists := &torrent.Lists{Dir: q.lists.Dir, Client: q.client}
	q.wg.Go(func() {
		lists.Refresh(context.Background(), sources)
		q.mu.Lock()
		q.refreshing = false
		q.trackers = q.lists.Merged(q.settings.Torrent.Sources(), q.settings.Torrent.Trackers)
		q.mu.Unlock()
	})
}

func (q *Queue) touched() {
	q.Changed()
	q.saves.Add(1)
	go func() {
		defer q.saves.Done()
		q.Save()
	}()
}

func (q *Queue) fill() {
	if q.closing {
		return
	}
	busy := 0
	for _, r := range q.live {
		if occupies(r.task) {
			busy++
		}
	}
	for _, j := range q.jobs {
		if busy >= q.settings.Active {
			return
		}
		if j.State == Waiting && !time.Now().Before(j.due) {
			j.State = Queued
		}
		if j.State != Queued || q.live[j.ID] != nil || q.erasing[j.ID] {
			continue
		}
		ctx, stop := context.WithCancel(context.Background())
		tune := q.tune
		tune.Parts = q.settings.Parts
		changed := func() { q.wg.Go(q.touched) }
		file := j.File
		file.Proxy = q.settings.Proxy
		var task worker = fetch.NewTask(file, q.client, q.bucket, tune, changed)
		if j.Media != nil {
			task = media.NewTask(file, q.settings.Limit, changed)
		}
		if j.Donkey != nil {
			task = edonkey.NewTask(file, q.donkey, q.client)
		}
		if j.Torrent != nil {
			q.refreshTrackers()
			s := q.settings.Torrent
			s.Trackers = q.trackers
			t := torrent.NewTask(j.File, q.torrents, s, changed)
			client := q.client
			t.Get = func(ctx context.Context, link, to string) error { return torrent.GetTorrent(ctx, client, link, to) }
			task = t
		}
		j.State, j.Trouble, j.Detail = Running, "", ""
		q.live[j.ID] = &running{task: task, stop: stop, got: j.Got(), start: j.Got()}
		busy++
		q.wg.Add(1)
		go q.run(ctx, j.ID, task)
	}
}

func (q *Queue) run(ctx context.Context, id int64, task worker) {
	defer q.wg.Done()
	err := task.Run(ctx)
	q.mu.Lock()
	var trash []string
	start := int64(0)
	if r := q.live[id]; r != nil {
		start = r.start
	}
	delete(q.live, id)
	j := q.find(id)
	var told, leaving *Job
	erasing := q.erasing[id]
	if j != nil {
		link := j.URL
		j.File = task.File()
		if link != "" {
			j.URL = link
		}
		var tr *fetch.Trouble
		switch {
		case err == nil:
			j.State, j.Ended, j.Visit = Done, time.Now().UnixMilli(), fetch.Visit{}
		case errors.As(err, &tr) && tr.Code == fetch.Network && j.State == Running && j.Tries < mostTries:
			if j.Got() > start {
				j.Tries = 0
			}
			j.Tries++
			j.State, j.Trouble, j.Detail, j.due = Waiting, tr.Code, tr.Detail, time.Now().Add(q.Again)
		case errors.As(err, &tr):
			j.State, j.Trouble, j.Detail, j.Ended = Failed, tr.Code, tr.Detail, time.Now().UnixMilli()
		case j.State == Running && !q.closing:
			j.State = Queued
		}
		if erasing {
			var kept bool
			if trash, kept = products(j.File); kept {
				delete(q.erasing, id)
				j.State, j.Trouble, j.Detail, j.Ended = Failed, ErrKept.Error(), "", time.Now().UnixMilli()
			} else {
				j.State, leaving = Paused, j
			}
		} else if j.State == Done || j.State == Failed {
			c := *j
			told = &c
		}
	} else {
		delete(q.erasing, id)
		q.drop(task.File())
	}
	words := q.settings.Words
	q.trim()
	q.fill()
	if told != nil {
		q.arm()
	}
	q.mu.Unlock()
	q.touched()
	if leaving != nil {
		q.leave(leaving, trash)
	}
	if told != nil {
		q.Ended(*told, words)
	}
}

func (q *Queue) leave(j *Job, trash []string) {
	var err error
	if len(trash) > 0 {
		err = q.Trash(trash)
	}
	q.mu.Lock()
	delete(q.erasing, j.ID)
	if err == nil {
		q.jobs = slices.DeleteFunc(q.jobs, func(o *Job) bool { return o == j })
		q.drop(j.File)
	} else {
		j.State, j.Trouble, j.Detail, j.Ended = Failed, ErrTrash.Error(), "", time.Now().UnixMilli()
	}
	q.mu.Unlock()
	q.touched()
}

func (q *Queue) trim() {
	ended := 0
	for i := len(q.jobs) - 1; i >= 0; i-- {
		if q.jobs[i].State == Done && !q.erasing[q.jobs[i].ID] {
			if ended++; ended > keepEnded {
				if q.jobs[i].Torrent != nil {
					q.drop(q.jobs[i].File)
				}
				q.jobs = slices.Delete(q.jobs, i, i+1)
			}
		}
	}
}

func (q *Queue) Add(link, dir, name, hash string) (int64, error) {
	return q.AddFrom(link, dir, name, hash, fetch.Visit{})
}

func (q *Queue) AddFrom(link, dir, name, hash string, visit fetch.Visit) (int64, error) {
	return q.AddMedia(link, dir, name, hash, visit, nil)
}

func (q *Queue) AddMedia(link, dir, name, hash string, visit fetch.Visit, choice *fetch.Media) (int64, error) {
	link, hash = strings.TrimSpace(link), strings.ToLower(strings.TrimSpace(hash))
	if choice == nil && fetch.Bilibili(link) {
		choice = &fetch.Media{}
	}
	if choice != nil && hash != "" {
		return 0, ErrHash
	}
	if !fetch.ValidLink(link) && !(fetch.FTP(link) && choice == nil && visit == (fetch.Visit{})) {
		return 0, ErrLink
	}
	if hash != "" && !fetch.ValidHash(hash) {
		return 0, ErrHash
	}
	if !visit.Valid() || !choice.Valid() || choice != nil && visit.More != "" {
		return 0, ErrVisit
	}
	q.mu.Lock()
	source, paperName := fetch.Paper(link)
	if source != "" && choice == nil {
		if !fetch.SameSite(link, source) {
			visit = fetch.Visit{}
		}
		if name == "" {
			name = paperName
		}
	} else {
		source = ""
	}
	if source == "" && visit == (fetch.Visit{}) && choice == nil {
		source = fetch.Mirror(link, q.settings.GitHub, q.settings.Hugging)
	}
	sortRoot := ""
	if dir == "" {
		dir = q.dir()
		if q.settings.Classify {
			if choice == nil {
				sortRoot = dir
			} else {
				category := "Videos"
				if choice.Quality < 0 {
					category = "Music"
				}
				dir = filepath.Join(dir, category)
				if st, err := os.Lstat(dir); err == nil && !st.IsDir() {
					q.mu.Unlock()
					return 0, ErrDir
				}
			}
		}
	}
	for _, j := range q.jobs {
		if j.URL == link && j.State != Done {
			q.mu.Unlock()
			return 0, ErrTwice
		}
	}
	if !Usable(dir) {
		q.mu.Unlock()
		return 0, ErrDir
	}
	q.next++
	id := q.next
	shown := fetch.CleanName(name)
	if shown == "" {
		shown = fetch.NameFor("", link)
	}
	q.jobs = append(q.jobs, &Job{ID: id, State: Queued, Added: time.Now().UnixMilli(),
		File: fetch.File{URL: link, Source: source, SortRoot: sortRoot, Dir: filepath.Clean(dir), Wanted: name, Name: shown, Size: -1, Hash: hash, Visit: visit, Media: choice}})
	q.fill()
	q.mu.Unlock()
	q.touched()
	return id, nil
}

func (q *Queue) edit(id int64, f func(*Job)) error {
	q.mu.Lock()
	j := q.find(id)
	if j == nil || q.erasing[id] {
		q.mu.Unlock()
		return ErrNone
	}
	f(j)
	q.fill()
	q.mu.Unlock()
	q.touched()
	return nil
}

func (q *Queue) halt(j *Job) {
	if r := q.live[j.ID]; r != nil {
		r.stop()
	}
}

func (q *Queue) Pause(id int64) error {
	return q.edit(id, func(j *Job) {
		if j.State == Queued || j.State == Running || j.State == Waiting {
			j.State = Paused
			q.halt(j)
		}
	})
}

func (q *Queue) Resume(id int64) error {
	return q.edit(id, func(j *Job) {
		if j.State == Paused || j.State == Failed || j.State == Waiting {
			j.State, j.Trouble, j.Detail, j.Ended, j.Tries = Queued, "", "", 0, 0
		}
	})
}

func (q *Queue) Restart(id int64) error {
	return q.edit(id, func(j *Job) {
		if q.live[id] == nil && (j.State == Failed || j.State == Paused || j.State == Waiting) {
			q.forget(j)
			j.State, j.Trouble, j.Detail, j.Ended, j.Tries = Queued, "", "", 0, 0
		}
	})
}

func (q *Queue) forget(j *Job) {
	q.drop(j.File)
	var tor *fetch.Torrent
	if j.Torrent != nil {
		tor = &fetch.Torrent{Key: j.Torrent.Key, Want: j.Torrent.Want, Sequential: j.Torrent.Sequential}
	}
	var donkey *fetch.Donkey
	size := int64(-1)
	if j.Donkey != nil {
		donkey, size = &fetch.Donkey{Hash: j.Donkey.Hash}, j.Size
	}
	j.File = fetch.File{Donkey: donkey, URL: j.URL, Source: j.Source, SortRoot: j.SortRoot, Dir: j.Dir, Wanted: j.Wanted, Name: j.Name, Size: size, Hash: j.Hash, Visit: j.Visit, Media: j.Media, Torrent: tor}
}

func (q *Queue) Relink(id int64, link string) error {
	link = strings.TrimSpace(link)
	if !fetch.ValidLink(link) && !fetch.FTP(link) {
		return ErrLink
	}
	return q.edit(id, func(j *Job) {
		if j.Donkey != nil || fetch.FTP(link) && j.Media != nil {
			return
		}
		if q.live[id] == nil && (j.State == Failed || j.State == Paused || j.State == Waiting) {
			if !fetch.SameSite(j.URL, link) {
				j.Visit = fetch.Visit{}
			}
			if j.URL != link && (j.Media != nil || fetch.FTP(link) || fetch.FTP(j.URL)) {
				q.forget(j)
			}
			if fetch.FTP(link) {
				j.Media = nil
			}
			j.Source, _ = fetch.Paper(link)
			if j.Source != "" && !fetch.SameSite(link, j.Source) {
				j.Visit = fetch.Visit{}
			}
			if j.Source == "" && j.Visit == (fetch.Visit{}) && j.Media == nil {
				j.Source = fetch.Mirror(link, q.settings.GitHub, q.settings.Hugging)
			}
			j.URL, j.State, j.Trouble, j.Detail, j.Ended = link, Queued, "", "", 0
		}
	})
}

func (q *Queue) Remove(id int64) error { return q.remove(id, false) }

func (q *Queue) Erase(id int64) error { return q.remove(id, true) }

func (q *Queue) remove(id int64, files bool) error {
	q.mu.Lock()
	i := slices.IndexFunc(q.jobs, func(j *Job) bool { return j.ID == id })
	if i < 0 {
		q.mu.Unlock()
		return ErrNone
	}
	j := q.jobs[i]
	if q.erasing[id] {
		q.mu.Unlock()
		return nil
	}
	files = files && (j.State == Done || j.Torrent != nil)
	if files && q.live[id] != nil {
		j.State, q.erasing[id] = Paused, true
		q.halt(j)
		q.mu.Unlock()
		q.touched()
		return nil
	}
	var trash []string
	if files {
		var kept bool
		if trash, kept = products(j.File); kept {
			q.mu.Unlock()
			return ErrKept
		}
	}
	if len(trash) > 0 {
		q.erasing[id] = true
		q.mu.Unlock()
		err := q.Trash(trash)
		q.mu.Lock()
		delete(q.erasing, id)
		if err != nil {
			q.fill()
			q.mu.Unlock()
			return ErrTrash
		}
		if i = slices.Index(q.jobs, j); i < 0 {
			q.mu.Unlock()
			return nil
		}
	}
	q.jobs = slices.Delete(q.jobs, i, i+1)
	if q.live[id] != nil {
		q.halt(j)
	} else {
		q.drop(j.File)
	}
	q.fill()
	q.mu.Unlock()
	q.touched()
	return nil
}

func (q *Queue) First(id int64) error {
	q.mu.Lock()
	i := slices.IndexFunc(q.jobs, func(j *Job) bool { return j.ID == id })
	if i < 0 {
		q.mu.Unlock()
		return ErrNone
	}
	j := q.jobs[i]
	q.jobs = slices.Insert(slices.Delete(q.jobs, i, i+1), 0, j)
	q.mu.Unlock()
	q.touched()
	return nil
}

func (q *Queue) Clear() {
	q.mu.Lock()
	q.jobs = slices.DeleteFunc(q.jobs, func(j *Job) bool {
		if q.erasing[j.ID] {
			return false
		}
		if j.State == Done && j.Torrent != nil {
			q.drop(j.File)
		}
		return j.State == Done
	})
	q.mu.Unlock()
	q.touched()
}

func (q *Queue) Set(change func(*Settings)) {
	q.mu.Lock()
	oldProxy := q.settings.Proxy
	change(&q.settings)
	q.settings.mend()
	if q.settings.Proxy != oldProxy {
		q.client.CloseIdleConnections()
		q.client = fetch.ProxyClient(q.settings.Proxy)
	}
	_ = q.torrents.Configure(q.settings.Torrent.Config(q.settings.Limit, q.settings.Proxy))
	q.donkey.Configure(q.donkeySettings())
	q.trackers = q.lists.Merged(q.settings.Torrent.Sources(), q.settings.Torrent.Trackers)
	q.bucket.SetRate(q.settings.Limit)
	q.fill()
	q.mu.Unlock()
	q.touched()
}

type View struct {
	ID      int64    `json:"id"`
	State   string   `json:"state"`
	Trouble string   `json:"trouble,omitempty"`
	Detail  string   `json:"detail,omitempty"`
	URL     string   `json:"url"`
	Dir     string   `json:"dir"`
	Name    string   `json:"name"`
	Size    int64    `json:"size"`
	Got     int64    `json:"got"`
	Rate    int64    `json:"rate"`
	Ranged  bool     `json:"ranged"`
	Added   int64    `json:"added"`
	Ended   int64    `json:"ended,omitempty"`
	Media   bool     `json:"media,omitempty"`
	Missed  []string `json:"missed,omitempty"`
	Torrent bool     `json:"torrent,omitempty"`
	Donkey  bool     `json:"donkey,omitempty"`
	Seeding bool     `json:"seeding,omitempty"`
	Pick    bool     `json:"pick,omitempty"`
	Peers   int      `json:"peers,omitempty"`
	Seeds   int      `json:"seeds,omitempty"`
	Lines   int      `json:"lines,omitempty"`
	Up      int64    `json:"up,omitempty"`
	Sent    int64    `json:"sent,omitempty"`
}

func (q *Queue) view(j *Job) View {
	f, rate := j.File, 0.0
	if r := q.live[j.ID]; r != nil {
		f, rate = r.task.File(), r.rate
		f.URL = j.URL
	}
	got := f.Got()
	if j.State == Done {
		got = f.Size
	}
	v := View{ID: j.ID, State: j.State, Trouble: j.Trouble, Detail: j.Detail, URL: fetch.Shown(f.URL), Dir: f.Dir, Name: f.Name, Size: f.Size, Got: got,
		Rate: int64(rate), Ranged: f.Ranged, Added: j.Added, Ended: j.Ended, Media: j.Media != nil, Missed: f.Missed}
	if r := q.live[j.ID]; r != nil {
		if t, ok := r.task.(*fetch.Task); ok {
			v.Lines = t.Lines()
		}
	}
	if f.Donkey != nil {
		v.Donkey = true
		if r := q.live[j.ID]; r != nil {
			if t, ok := r.task.(*edonkey.Task); ok {
				v.Peers = t.Live().Sources
			}
		}
	}
	if f.Torrent != nil {
		v.Torrent, v.Seeding, v.Pick, v.Sent = true, f.Torrent.Finished, f.Torrent.Pick, f.Torrent.Uploaded
		if r := q.live[j.ID]; r != nil {
			if t, ok := r.task.(*torrent.Task); ok {
				l := t.Live()
				v.Peers, v.Seeds, v.Up = l.Peers, l.Seeds, l.UpRate
				v.Rate = l.Rate
			}
		}
	}
	return v
}

func (q *Queue) Parts(id int64) (fetch.Detail, error) {
	q.mu.Lock()
	defer q.mu.Unlock()
	j := q.find(id)
	if j == nil || j.Media != nil || j.Torrent != nil || j.Donkey != nil {
		return fetch.Detail{}, ErrNone
	}
	if r := q.live[id]; r != nil {
		if t, ok := r.task.(*fetch.Task); ok {
			return t.Detail(), nil
		}
	}
	return fetch.Still(j.File, q.settings.Parts), nil
}

func (q *Queue) List() ([]View, Settings) {
	q.mu.Lock()
	defer q.mu.Unlock()
	out := make([]View, 0, len(q.jobs))
	for _, j := range q.jobs {
		out = append(out, q.view(j))
	}
	s := q.settings
	s.Dir = q.dir()
	s.Words = nil
	return out, s
}

func (q *Queue) Words() map[string]string {
	q.mu.Lock()
	defer q.mu.Unlock()
	return q.settings.Words
}

func (q *Queue) Tick(passed time.Duration) []View {
	q.mu.Lock()
	defer q.mu.Unlock()
	var out []View
	for _, j := range q.jobs {
		r := q.live[j.ID]
		if r == nil {
			continue
		}
		f := r.task.File()
		got := f.Got()
		now := max(0, float64(got-r.got)) / passed.Seconds()
		r.got = got
		if r.rate == 0 {
			r.rate = now
		} else {
			r.rate += 0.3 * (now - r.rate)
		}
		out = append(out, q.view(j))
	}
	return out
}

func (q *Queue) Busy() (moving, waiting bool) {
	q.mu.Lock()
	due := false
	for _, j := range q.jobs {
		if j.State == Waiting {
			waiting = true
			due = due || !time.Now().Before(j.due)
		}
	}
	if due {
		q.fill()
	}
	moving = len(q.live) > 0
	q.mu.Unlock()
	if due {
		q.touched()
	}
	return moving, waiting
}

func (q *Queue) Unsaved() bool { return q.unsaved.Load() }

func (q *Queue) Save() {
	q.saving.Lock()
	err := q.write()
	was := q.unsaved.Swap(err != nil)
	q.saving.Unlock()
	if was != (err != nil) {
		q.Changed()
	}
}

func (q *Queue) write() error {
	q.mu.Lock()
	s := saved{Next: q.next, Settings: q.settings, Jobs: make([]Job, 0, len(q.jobs))}
	tasks := map[int]worker{}
	for i, j := range q.jobs {
		s.Jobs = append(s.Jobs, *j)
		if r := q.live[j.ID]; r != nil {
			tasks[i] = r.task
		}
	}
	q.mu.Unlock()
	for i, t := range tasks {
		if f := t.Durable(); f.Dir != "" {
			f.URL = s.Jobs[i].URL
			s.Jobs[i].File = f
		}
	}
	raw, err := json.Marshal(s)
	if err != nil {
		return err
	}
	return replace(q.path, raw)
}

func replace(path string, raw []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(path), ".jobs-*")
	if err != nil {
		return err
	}
	_, err = f.Write(raw)
	if err == nil {
		err = f.Sync()
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err == nil {
		err = os.Rename(f.Name(), path)
	}
	if err != nil {
		os.Remove(f.Name())
	}
	return err
}

func (q *Queue) Close() {
	q.mu.Lock()
	q.closing = true
	for _, r := range q.live {
		r.stop()
	}
	q.mu.Unlock()
	q.wg.Wait()
	q.saves.Wait()
	q.Save()
	q.torrents.Close()
	q.donkey.Close()
}
