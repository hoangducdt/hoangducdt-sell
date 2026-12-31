package torrent

import (
	"context"
	"errors"
	"fmt"
	"io"
	"maps"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"sell-get/internal/fetch"
)

const (
	Bad     = "torrent"
	Missing = "libtorrent"
	Same    = "same"
)

type Settings struct {
	SeedRatio   int      `json:"seedRatio"`
	SeedMinutes int      `json:"seedMinutes"`
	MetaTimeout int      `json:"metaTimeout"`
	Allocate    bool     `json:"allocate,omitempty"`
	KeepTorrent bool     `json:"keepTorrent,omitempty"`
	Trackers    []string `json:"trackers,omitempty"`
	Peers       []string `json:"peers,omitempty"`
	NoDHT       bool     `json:"noDHT,omitempty"`
	NoLSD       bool     `json:"noLSD,omitempty"`
	NoUTP       bool     `json:"noUTP,omitempty"`
	NoUPnP      bool     `json:"noUPnP,omitempty"`
	Encryption  string   `json:"encryption"`
	Port        int      `json:"port"`
	Connections int      `json:"connections"`
	Up          int64    `json:"up"`
	NoWeb       bool     `json:"noWebTrackers,omitempty"`
	WebSources  []string `json:"webSources,omitempty"`
}

func (s Settings) Sources() []string {
	if s.NoWeb {
		return nil
	}
	if len(s.WebSources) > 0 {
		return s.WebSources
	}
	return WebSources
}

func (s *Settings) Mend() {
	if s.Encryption != "force" && s.Encryption != "off" {
		s.Encryption = "allow"
	}
	if s.Connections < 20 || s.Connections > 2000 {
		s.Connections = 500
	}
	if s.MetaTimeout < 5 || s.MetaTimeout > 300 {
		s.MetaTimeout = 60
	}
	if s.Port < 0 || s.Port > 65535 {
		s.Port = 0
	}
	s.Up = max(0, s.Up)
	s.SeedRatio = min(max(0, s.SeedRatio), 10000)
	s.SeedMinutes = min(max(0, s.SeedMinutes), 43200)
	s.Trackers = slices.DeleteFunc(slices.Clone(s.Trackers), func(t string) bool { return !Announce(t) })
	s.WebSources = slices.DeleteFunc(slices.Clone(s.WebSources), func(w string) bool {
		u, err := url.Parse(w)
		return err != nil || u.Host == "" || u.Scheme != "https" && u.Scheme != "http"
	})
}

func Announce(link string) bool {
	if len(link) > 2048 || strings.ContainsAny(link, " \t\r\n") {
		return false
	}
	u, err := url.Parse(link)
	if err != nil || u.Host == "" {
		return false
	}
	switch strings.ToLower(u.Scheme) {
	case "http", "https", "udp", "ws", "wss":
		return true
	}
	return false
}

func (s Settings) Config(down int64, proxy string) map[string]any {
	return map[string]any{"dht": !s.NoDHT, "lsd": !s.NoLSD, "utp": !s.NoUTP, "upnp": !s.NoUPnP, "encryption": s.Encryption,
		"port": s.Port, "connections": s.Connections, "up": s.Up, "down": max(0, down), "proxy": proxy}
}

type Live struct {
	Stat
	Meta bool `json:"meta"`
}

type Task struct {
	mu        sync.Mutex
	f         fetch.File
	live      Live
	e         *Engine
	s         Settings
	moved     func()
	wait      time.Duration
	details   chan Event
	send      func(map[string]any) error
	renames   map[string]string
	saveEvery time.Duration
	added     bool
	Get       func(ctx context.Context, link, to string) error
}

func NewTask(f fetch.File, e *Engine, s Settings, changed func()) *Task {
	t := &Task{f: f, e: e, s: s, moved: changed, wait: 10 * time.Second, details: make(chan Event, 1), saveEvery: time.Minute}
	if e != nil {
		t.send = e.Send
	}
	return t
}

func IsMagnet(link string) bool {
	return strings.HasPrefix(strings.ToLower(link), "magnet:?") && len(link) <= 8192 &&
		(strings.Contains(strings.ToLower(link), "xt=urn:btih:") || strings.Contains(strings.ToLower(link), "xt=urn:btmh:"))
}

func IsFile(path string) bool {
	if !filepath.IsAbs(path) || !strings.EqualFold(filepath.Ext(path), ".torrent") {
		return false
	}
	st, err := os.Stat(path)
	return err == nil && st.Mode().IsRegular() && st.Size() <= 64<<20
}

const mostTorrent = 64 << 20

func IsRemote(link string) bool {
	u, err := url.Parse(link)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Host != "" && strings.EqualFold(path.Ext(u.Path), ".torrent")
}

func GetTorrent(ctx context.Context, client *http.Client, link, to string) error {
	r, err := http.NewRequestWithContext(ctx, http.MethodGet, link, nil)
	if err != nil {
		return err
	}
	resp, err := client.Do(r)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("status %d", resp.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, mostTorrent+1))
	if err != nil {
		return err
	}
	if len(raw) > mostTorrent {
		return errors.New("torrent file too big")
	}
	if err := os.MkdirAll(filepath.Dir(to), 0o700); err != nil {
		return err
	}
	return write(to, raw)
}

func (t *Task) source(ctx context.Context, f fetch.File) (string, string, error) {
	switch {
	case IsMagnet(f.URL):
		return "magnet", f.URL, nil
	case IsFile(f.URL):
		return "file", f.URL, nil
	case IsRemote(f.URL) && t.Get != nil:
		local := filepath.Join(t.e.Dir(), strconv.FormatInt(f.Torrent.Key, 10)+".torrent")
		if !IsFile(local) {
			if err := t.Get(ctx, f.URL, local); err != nil {
				return "", "", trouble(fetch.Network, err.Error())
			}
		}
		return "file", local, nil
	}
	return "", "", trouble(Bad, "source")
}

func (t *Task) File() fetch.File {
	t.mu.Lock()
	defer t.mu.Unlock()
	f := t.f
	if f.Torrent != nil {
		c := *f.Torrent
		c.Files = slices.Clone(c.Files)
		c.Want = slices.Clone(c.Want)
		f.Torrent = &c
	}
	return f
}

func (t *Task) Durable() fetch.File { return t.File() }

func (t *Task) Live() Live {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.live
}

func (t *Task) Seeding() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.f.Torrent != nil && t.f.Torrent.Finished
}

func (t *Task) set(change func(*fetch.File)) {
	t.mu.Lock()
	change(&t.f)
	t.mu.Unlock()
	if t.moved != nil {
		t.moved()
	}
}

func (t *Task) key() int64 {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.f.Torrent.Key
}

func (t *Task) Want(want []bool) error {
	t.mu.Lock()
	tor := t.f.Torrent
	if tor == nil || len(tor.Files) == 0 || len(want) != len(tor.Files) || !slices.Contains(want, true) {
		t.mu.Unlock()
		return ErrPath
	}
	tor.Want = slices.Clone(want)
	tor.Finished = false
	tor.Pick = false
	t.f.Size = 0
	for i, e := range tor.Files {
		if want[i] {
			t.f.Size += e.Size
		}
	}
	order := t.begin(&t.f)
	t.mu.Unlock()
	if t.moved != nil {
		t.moved()
	}
	return t.send(order)
}

func (t *Task) Sequential(on bool) error {
	t.mu.Lock()
	t.f.Torrent.Sequential = on
	key := t.f.Torrent.Key
	t.mu.Unlock()
	return t.send(map[string]any{"op": "sequential", "id": key, "on": on})
}

func (t *Task) Detail(ctx context.Context) (Report, error) {
	t.mu.Lock()
	added := t.added
	t.mu.Unlock()
	if !added {
		return Report{Trackers: []Tracker{}, Peers: []Peer{}}, nil
	}
	select {
	case <-t.details:
	default:
	}
	if err := t.send(map[string]any{"op": "detail", "id": t.key()}); err != nil {
		return Report{}, err
	}
	select {
	case ev := <-t.details:
		r := Report{Trackers: ev.Trackers, Peers: ev.Peers}
		if ev.Health != nil {
			r.Health = *ev.Health
		}
		return r, nil
	case <-ctx.Done():
		return Report{}, ctx.Err()
	}
}

func trouble(code, detail string) *fetch.Trouble {
	return &fetch.Trouble{Code: code, Detail: detail}
}

func failure(err error) error {
	switch {
	case errors.Is(err, ErrMissing):
		return trouble(Missing, "")
	case errors.Is(err, ErrGone):
		return trouble(fetch.Network, "torrent engine stopped")
	}
	return trouble(Bad, err.Error())
}

func (t *Task) Run(ctx context.Context) error {
	f := t.File()
	key := f.Torrent.Key
	ready := make(chan struct{}, 1)
	take, stop := t.e.Listen(ready, key)
	defer stop()
	order := map[string]any{"op": "add", "id": key, "dir": f.Dir, "meta_timeout": max(5, t.s.MetaTimeout),
		"sequential": f.Torrent.Sequential, "allocate": t.s.Allocate, "trackers": t.s.Trackers, "peers": t.s.Peers}
	kind, where, err := t.source(ctx, f)
	if err != nil {
		return err
	}
	order[kind] = where
	if err := t.send(order); err != nil {
		return failure(err)
	}
	t.mu.Lock()
	t.added = true
	t.mu.Unlock()
	saves := time.NewTicker(t.saveEvery)
	defer saves.Stop()
	for {
		select {
		case <-ctx.Done():
			t.unload(ready, take)
			return ctx.Err()
		case <-saves.C:
			_ = t.send(map[string]any{"op": "save", "id": key})
			continue
		case <-ready:
		}
		for _, ev := range take() {
			if err, end := t.handle(ev); end {
				t.unload(ready, take)
				return err
			}
		}
	}
}

func (t *Task) begin(f *fetch.File) map[string]any {
	tor := f.Torrent
	renames := maps.Clone(t.renames)
	if renames == nil {
		renames = map[string]string{}
	}
	if !tor.Begun && tor.Got == 0 && len(f.Made) == 0 {
		name, taken := Place(f.Dir, tor.Files, map[int]string{})
		tor.Files = slices.Clone(tor.Files)
		for i, p := range taken {
			tor.Files[i].Path, renames[strconv.Itoa(i)] = p, p
		}
		if len(taken) > 0 {
			f.Name = name
		}
	}
	if tor.Begun {
		tor.Files = slices.Clone(tor.Files)
		for i, p := range strangers(f) {
			tor.Files[i].Path, renames[strconv.Itoa(i)] = p, p
		}
	}
	t.renames, tor.Begun = renames, true
	return map[string]any{"op": "start", "id": tor.Key, "want": tor.Want, "rename": renames}
}

func strangers(f *fetch.File) map[int]string {
	mine, used := map[string]bool{}, map[string]bool{}
	for _, m := range f.Made {
		mine[m.Name] = true
	}
	for _, e := range f.Torrent.Files {
		used[strings.ToLower(e.Path)] = true
	}
	free := func(p string) bool {
		_, err := os.Lstat(filepath.Join(f.Dir, p))
		return err != nil
	}
	moved := map[int]string{}
	for i, e := range f.Torrent.Files {
		if e.Pad || i >= len(f.Torrent.Want) || !f.Torrent.Want[i] || mine[e.Path] || free(e.Path) {
			continue
		}
		dir, base := path.Split(e.Path)
		for n := 1; ; n++ {
			if to := dir + numberedName(base, n); !used[strings.ToLower(to)] && free(to) {
				moved[i], used[strings.ToLower(to)] = to, true
				break
			}
		}
	}
	return moved
}

type moment int

const (
	growing moment = iota
	halted
	whole
)

func mark(f *fetch.File, at moment) {
	if !f.Torrent.Begun {
		return
	}
	old := map[string]fetch.Made{}
	for _, m := range f.Made {
		old[m.Name] = m
	}
	made := make([]fetch.Made, 0, len(old))
	for i, e := range f.Torrent.Files {
		if e.Pad {
			continue
		}
		m, known := old[e.Path]
		if i < len(f.Torrent.Want) && f.Torrent.Want[i] && !m.Whole && !(known && at == growing) {
			if now := fetch.Mark(f.Dir, e.Path); now.Inode != 0 && (!known || now.Inode == m.Inode) {
				m, known = now, true
				m.Whole = at == whole
			}
		}
		if known {
			made = append(made, m)
		}
	}
	f.Made = made
}

func (t *Task) unload(ready chan struct{}, take func() []Event) {
	defer t.set(func(f *fetch.File) { mark(f, halted) })
	key := t.key()
	if t.send(map[string]any{"op": "unload", "id": key}) != nil {
		return
	}
	deadline := time.After(t.wait)
	for {
		select {
		case <-deadline:
			return
		case <-ready:
		}
		for _, ev := range take() {
			if ev.Ev == "unloaded" || ev.Ev == "gone" {
				return
			}
			if ev.Stat != nil {
				t.record(*ev.Stat)
			}
		}
	}
}

func (t *Task) record(s Stat) {
	t.set(func(f *fetch.File) {
		f.Torrent.Got = s.Got
		if s.Want > 0 {
			f.Size = s.Want
		}
		f.Torrent.Uploaded = max(f.Torrent.Uploaded, s.Uploaded)
		f.Torrent.Seeded = max(f.Torrent.Seeded, s.Seeded)
		if !f.Torrent.Finished {
			mark(f, growing)
		}
	})
	t.mu.Lock()
	t.live.Stat = s
	t.mu.Unlock()
}

func (t *Task) limitReached() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	tor := t.f.Torrent
	ratio := 0
	if t.f.Size > 0 {
		ratio = int(tor.Uploaded * 100 / t.f.Size)
	}
	return (t.s.SeedRatio > 0 && ratio >= t.s.SeedRatio) || (t.s.SeedMinutes > 0 && tor.Seeded >= int64(t.s.SeedMinutes)*60)
}

func (t *Task) handle(ev Event) (error, bool) {
	switch ev.Ev {
	case "meta":
		return t.meta(ev.Meta)
	case "stat":
		t.record(*ev.Stat)
		if t.Seeding() && t.limitReached() {
			return nil, true
		}
	case "finished":
		t.set(func(f *fetch.File) { mark(f, whole); f.Torrent.Finished = true; f.Torrent.Got = f.Size })
		if t.limitReached() {
			return nil, true
		}
	case "detail":
		select {
		case t.details <- ev:
		default:
		}
	case "gone":
		return trouble(fetch.Network, "torrent engine stopped"), true
	case "error":
		switch ev.Code {
		case "keep", "peer":
			return nil, false
		case "meta_timeout":
			return trouble(fetch.Network, "metadata "+ev.Detail+"s"), true
		case "storage":
			return trouble(fetch.Write, ev.Detail), true
		case "twice":
			return trouble(Same, ev.Detail), true
		}
		return trouble(Bad, ev.Detail), true
	}
	return nil, false
}

func (t *Task) meta(m Meta) (error, bool) {
	renames, err := Plan(m.Files)
	if err != nil {
		return trouble(fetch.Unsafe, "path"), true
	}
	name := fetch.CleanName(m.Name)
	if name == "" {
		return trouble(fetch.Unsafe, "name"), true
	}
	var order map[string]any
	first := false
	t.set(func(f *fetch.File) {
		tor := f.Torrent
		first = len(tor.Files) == 0
		if first {
			name, renames = Place(f.Dir, m.Files, renames)
		} else if len(tor.Files) == len(m.Files) {
			name = f.Name
			renames = map[int]string{}
			for i, e := range m.Files {
				if !e.Pad && tor.Files[i].Path != e.Path {
					renames[i] = tor.Files[i].Path
				}
			}
		}
		if len(tor.Want) != len(m.Files) {
			tor.Want = make([]bool, len(m.Files))
			for i, e := range m.Files {
				tor.Want[i] = !e.Pad
			}
		}
		for i, e := range m.Files {
			if e.Pad {
				tor.Want[i] = false
			}
		}
		tor.Files = slices.Clone(m.Files)
		for i, p := range renames {
			tor.Files[i].Path = p
		}
		if m.V1 != "" || tor.V1 == "" {
			tor.V1, tor.V2 = m.V1, m.V2
		}
		if m.Comment != "" || m.Creator != "" {
			tor.Comment, tor.Creator, tor.Created = m.Comment, m.Creator, m.Created
		}
		tor.Private, tor.Pieces, tor.Piece = m.Private, m.Pieces, m.Piece
		f.Name = name
		f.Size = 0
		for i, e := range m.Files {
			if tor.Want[i] {
				f.Size += e.Size
			}
		}
		named := map[string]string{}
		for i, p := range renames {
			named[strconv.Itoa(i)] = p
		}
		t.renames = named
		if !tor.Pick {
			order = t.begin(f)
		}
	})
	t.mu.Lock()
	t.live.Meta = true
	t.mu.Unlock()
	if order != nil {
		if err := t.send(order); err != nil {
			return failure(err), true
		}
	}
	f := t.File()
	if first && t.s.KeepTorrent && IsMagnet(f.URL) {
		_ = t.send(map[string]any{"op": "keep", "id": f.Torrent.Key, "path": filepath.Join(f.Dir, Free(f.Dir, f.Name+".torrent"))})
	}
	return nil, false
}

func Drop(dir string, f fetch.File) {
	if f.Torrent == nil {
		return
	}
	os.Remove(filepath.Join(dir, strconv.FormatInt(f.Torrent.Key, 10)+".resume"))
	os.Remove(filepath.Join(dir, strconv.FormatInt(f.Torrent.Key, 10)+".torrent"))
	for _, hash := range []string{f.Torrent.V1, f.Torrent.V2} {
		if f.Dir != "" && len(hash) >= 40 && !strings.ContainsFunc(hash, func(r rune) bool { return !strings.ContainsRune("0123456789abcdef", r) }) {
			os.Remove(filepath.Join(f.Dir, "."+hash[:40]+".parts"))
		}
	}
}
