package lan

import (
	"bufio"
	"context"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type request struct {
	Op     string  `json:"op"`
	ID     string  `json:"id"`
	Folder string  `json:"folder"`
	Path   string  `json:"path"`
	URL    string  `json:"url"`
	Mime   string  `json:"mime"`
	Title  string  `json:"title"`
	At     int64   `json:"at"`
	To     float64 `json:"to"`
}

type session struct {
	outMu   sync.Mutex
	out     *json.Encoder
	mu      sync.Mutex
	devices map[string]Device

	p      player
	h      *host
	title  string
	base   int64
	length int64
	stop   context.CancelFunc
}

func (s *session) say(m map[string]any) {
	s.outMu.Lock()
	defer s.outMu.Unlock()
	_ = s.out.Encode(m)
}

func (s *session) fail(code string, err error) {
	m := map[string]any{"t": "error", "code": code}
	if err != nil {
		m["text"] = err.Error()
	}
	s.say(m)
}

func (s *session) device(id string) (Device, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	d, ok := s.devices[id]
	return d, ok
}

func (s *session) end() {
	if s.stop != nil {
		s.stop()
		s.stop = nil
	}
	if s.p != nil {
		s.p.close()
		s.p = nil
	}
	if s.h != nil {
		s.h.close()
		s.h = nil
	}
}

func (s *session) cast(ctx context.Context, r request) {
	s.end()
	d, ok := s.device(r.ID)
	if !ok || d.Kind == "server" {
		s.fail("gone", nil)
		return
	}
	m := Media{URL: r.URL, Mime: r.Mime, Title: r.Title}
	s.title, s.base, s.length = r.Title, 0, 0
	if r.Path != "" {
		if i, err := os.Stat(r.Path); err != nil || !i.Mode().IsRegular() || !filepath.IsAbs(r.Path) {
			s.fail("file", err)
			return
		}
		p, err := inspect(ctx, r.Path, d.Kind)
		if err != nil {
			s.fail("file", err)
			return
		}
		h, err := serve(r.Path, p, d.Host, d.Kind)
		if err != nil {
			s.fail("network", err)
			return
		}
		s.h, s.length = h, int64(p.Seconds*1000)
		if !p.Direct {
			s.base = r.At
		}
		m = Media{URL: h.url(s.base), Mime: p.Mime, Title: r.Title, Live: !p.Direct}
	} else if !strings.HasPrefix(r.URL, "http://") && !strings.HasPrefix(r.URL, "https://") {
		s.fail("address", nil)
		return
	}
	if m.Mime == "" {
		m.Mime = "video/mp4"
	}
	if d.Kind == "chromecast" {
		c, err := dialCast(d)
		if err != nil {
			s.fail("device", err)
			s.end()
			return
		}
		s.p = c
	} else {
		s.p = &renderer{d}
	}
	if err := s.p.load(m); err != nil {
		s.fail("refused", err)
		s.end()
		return
	}
	if r.At > 0 && !m.Live {
		time.Sleep(500 * time.Millisecond)
		_ = s.p.do("seek", float64(r.At))
	}
	watch, stop := context.WithCancel(ctx)
	s.stop = stop
	go s.watch(watch, s.p, d, s.base, s.length)
}

func (s *session) watch(ctx context.Context, p player, d Device, base, length int64) {
	bad := 0
	for {
		st, err := p.status()
		if ctx.Err() != nil {
			return
		}
		if err != nil {
			if bad++; bad >= 3 {
				s.fail("lost", err)
				return
			}
		} else {
			bad = 0
			st.Position += base
			if length > 0 {
				st.Length = length
			}
			s.say(map[string]any{"t": "status", "device": d.Name, "id": d.ID, "state": st.State, "position": st.Position, "length": st.Length})
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(time.Second):
		}
	}
}

func (s *session) control(ctx context.Context, r request, last request) {
	if s.p == nil {
		return
	}
	if r.Op == "seek" && s.h != nil && !s.h.p.Direct {
		last.At = max(0, int64(r.To))
		s.cast(ctx, last)
		return
	}
	if err := s.p.do(r.Op, r.To); err != nil {
		s.fail("refused", err)
	}
}

func Serve(ctx context.Context, in io.Reader, out io.Writer) error {
	ctx, stop := context.WithCancel(ctx)
	defer stop()
	s := &session{out: json.NewEncoder(out), devices: map[string]Device{}}
	s.out.SetEscapeHTML(false)
	defer s.end()
	var searching sync.Mutex
	var last request
	lines := bufio.NewScanner(in)
	lines.Buffer(make([]byte, 0, 4096), 1<<20)
	for lines.Scan() {
		var r request
		if json.Unmarshal(lines.Bytes(), &r) != nil {
			continue
		}
		switch r.Op {
		case "find":
			if !searching.TryLock() {
				continue
			}
			go func() {
				defer searching.Unlock()
				look, end := context.WithTimeout(ctx, 4*time.Second)
				defer end()
				Search(look, func(d Device) {
					s.mu.Lock()
					s.devices[d.ID] = d
					s.mu.Unlock()
					s.say(map[string]any{"t": "device", "device": d})
				})
				s.say(map[string]any{"t": "found"})
			}()
		case "list":
			d, ok := s.device(r.ID)
			if !ok || d.Kind != "server" {
				s.fail("gone", nil)
				continue
			}
			go func() {
				items, err := Browse(d, r.Folder)
				if err != nil {
					s.fail("device", err)
					return
				}
				s.say(map[string]any{"t": "list", "id": r.ID, "folder": r.Folder, "items": items})
			}()
		case "cast":
			last = r
			s.cast(ctx, r)
		case "pause", "play", "seek", "volume":
			s.control(ctx, r, last)
		case "stop":
			s.end()
			s.say(map[string]any{"t": "status", "state": "off"})
		}
	}
	return lines.Err()
}
