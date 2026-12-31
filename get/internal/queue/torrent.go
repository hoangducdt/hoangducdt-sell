package queue

import (
	"context"
	"net/url"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"sell-get/internal/fetch"
	"sell-get/internal/torrent"
)

type Files struct {
	Files []fetch.TorrentFile `json:"files"`
	Want  []bool              `json:"want"`
	Got   []int64             `json:"got,omitempty"`
	Pick  bool                `json:"pick"`
	Seq   bool                `json:"sequential"`
	Info  fetch.Torrent       `json:"info"`
}

func torrentName(source string) string {
	if torrent.IsMagnet(source) {
		if u, err := url.Parse(source); err == nil {
			if n := fetch.CleanName(u.Query().Get("dn")); n != "" {
				return n
			}
			for _, xt := range u.Query()["xt"] {
				if i := strings.LastIndexByte(xt, ':'); i >= 0 {
					return fetch.CleanName(xt[i+1:])
				}
			}
		}
		return "magnet"
	}
	if torrent.IsRemote(source) {
		if u, err := url.Parse(source); err == nil {
			base := path.Base(u.Path)
			return fetch.CleanName(strings.TrimSuffix(base, path.Ext(base)))
		}
	}
	return fetch.CleanName(strings.TrimSuffix(filepath.Base(source), filepath.Ext(source)))
}

func (q *Queue) AddTorrent(source, dir string, pick bool) (int64, error) {
	source = strings.TrimSpace(source)
	if !torrent.IsMagnet(source) && !torrent.IsFile(source) && !torrent.IsRemote(source) {
		return 0, ErrLink
	}
	q.mu.Lock()
	if dir == "" {
		dir = q.dir()
	}
	for _, j := range q.jobs {
		if j.URL == source && j.State != Done {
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
	q.jobs = append(q.jobs, &Job{ID: id, State: Queued, Added: time.Now().UnixMilli(),
		File: fetch.File{URL: source, Dir: filepath.Clean(dir), Name: torrentName(source), Size: -1, Torrent: &fetch.Torrent{Key: id, Pick: pick}}})
	q.fill()
	q.mu.Unlock()
	q.touched()
	return id, nil
}

func (q *Queue) torrentTask(id int64) (*Job, *torrent.Task) {
	j := q.find(id)
	if j == nil || j.Torrent == nil || q.erasing[id] {
		return nil, nil
	}
	if r := q.live[id]; r != nil {
		t, _ := r.task.(*torrent.Task)
		return j, t
	}
	return j, nil
}

func (q *Queue) Files(id int64) (Files, error) {
	q.mu.Lock()
	j, t := q.torrentTask(id)
	q.mu.Unlock()
	if j == nil {
		return Files{}, ErrNone
	}
	f := j.File
	if t != nil {
		f = t.File()
	}
	out := Files{Files: slices.Clone(f.Torrent.Files), Want: slices.Clone(f.Torrent.Want), Pick: f.Torrent.Pick, Seq: f.Torrent.Sequential, Info: *f.Torrent}
	out.Info.Files, out.Info.Want = nil, nil
	if t != nil {
		out.Got = t.Live().Files
	}
	return out, nil
}

func (q *Queue) Want(id int64, want []bool) error {
	q.mu.Lock()
	j, t := q.torrentTask(id)
	if j == nil {
		q.mu.Unlock()
		return ErrNone
	}
	if len(want) != len(j.Torrent.Files) || !slices.Contains(want, true) {
		q.mu.Unlock()
		return torrent.ErrPath
	}
	if t != nil {
		q.mu.Unlock()
		err := t.Want(want)
		q.touched()
		return err
	}
	j.Torrent.Want, j.Torrent.Pick, j.Torrent.Finished = slices.Clone(want), false, false
	j.Size = 0
	for i, f := range j.Torrent.Files {
		if want[i] {
			j.Size += f.Size
		}
	}
	q.mu.Unlock()
	q.touched()
	return nil
}

func (q *Queue) Sequential(id int64, on bool) error {
	q.mu.Lock()
	j, t := q.torrentTask(id)
	if j == nil {
		q.mu.Unlock()
		return ErrNone
	}
	if t == nil {
		j.Torrent.Sequential = on
		q.mu.Unlock()
		q.touched()
		return nil
	}
	q.mu.Unlock()
	return t.Sequential(on)
}

func (q *Queue) Detail(id int64) (torrent.Report, error) {
	q.mu.Lock()
	j, t := q.torrentTask(id)
	q.mu.Unlock()
	if j == nil {
		return torrent.Report{}, ErrNone
	}
	if t == nil {
		return torrent.Report{Trackers: []torrent.Tracker{}, Peers: []torrent.Peer{}}, nil
	}
	ctx, stop := context.WithTimeout(context.Background(), 3*time.Second)
	defer stop()
	return t.Detail(ctx)
}
