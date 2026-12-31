package torrent

import (
	"bufio"
	"bytes"
	_ "embed"
	"encoding/json"
	"errors"
	"io"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"
)

//go:embed session.py
var script string

var (
	ErrMissing = errors.New("libtorrent")
	ErrGone    = errors.New("engine")
)

type Meta struct {
	Name    string  `json:"name"`
	Files   []Entry `json:"files"`
	V1      string  `json:"v1"`
	V2      string  `json:"v2"`
	Comment string  `json:"comment"`
	Creator string  `json:"creator"`
	Created int64   `json:"created"`
	Private bool    `json:"private"`
	Pieces  int     `json:"pieces"`
	Piece   int64   `json:"piece"`
	Size    int64   `json:"size"`
}

type Stat struct {
	ID         int64   `json:"id"`
	State      string  `json:"state"`
	Paused     bool    `json:"paused"`
	Got        int64   `json:"got"`
	Want       int64   `json:"want"`
	Rate       int64   `json:"rate"`
	UpRate     int64   `json:"up_rate"`
	Uploaded   int64   `json:"uploaded"`
	Downloaded int64   `json:"downloaded"`
	Peers      int     `json:"peers"`
	Seeds      int     `json:"seeds"`
	AllPeers   int     `json:"total_peers"`
	AllSeeds   int     `json:"total_seeds"`
	Copies     float64 `json:"copies"`
	Seeding    bool    `json:"seeding"`
	Seeded     int64   `json:"seeded"`
	Announce   int64   `json:"next_announce"`
	Files      []int64 `json:"files"`
}

type Tracker struct {
	URL      string `json:"url"`
	Tier     int    `json:"tier"`
	Working  bool   `json:"working"`
	Updating bool   `json:"updating"`
	Verified bool   `json:"verified"`
	Message  string `json:"message"`
	Seeds    int    `json:"seeds"`
	Leeches  int    `json:"leeches"`
	Peers    int    `json:"peers"`
}

type Peer struct {
	Host     string  `json:"host"`
	Port     int     `json:"port"`
	Client   string  `json:"client"`
	Down     int64   `json:"down"`
	Up       int64   `json:"up"`
	Progress float64 `json:"progress"`
	Seed     bool    `json:"seed"`
}

type Event struct {
	Ev       string    `json:"ev"`
	ID       int64     `json:"id"`
	Code     string    `json:"code"`
	Detail   string    `json:"detail"`
	Jobs     []Stat    `json:"jobs"`
	Trackers []Tracker `json:"trackers"`
	Peers    []Peer    `json:"peers"`
	Health   *Health   `json:"health,omitempty"`
	Meta
	Stat *Stat `json:"-"`
}

type Health struct {
	Copies float64 `json:"copies"`
	Next   int     `json:"next"`
	Down   int64   `json:"down"`
	Up     int64   `json:"up"`
	Seeds  int     `json:"seeds"`
	Peers  int     `json:"peers"`
	Swarm  int     `json:"swarmSeeds"`
	Crowd  int     `json:"swarmPeers"`
}

type Report struct {
	Trackers []Tracker `json:"trackers"`
	Peers    []Peer    `json:"peers"`
	Health   Health    `json:"health"`
}

type box struct {
	mu    sync.Mutex
	queue []Event
	ready chan struct{}
}

func (b *box) push(e Event) {
	b.mu.Lock()
	if n := len(b.queue); e.Stat != nil && n > 0 && b.queue[n-1].Stat != nil {
		b.queue[n-1] = e
	} else {
		b.queue = append(b.queue, e)
	}
	b.mu.Unlock()
	select {
	case b.ready <- struct{}{}:
	default:
	}
}

func (b *box) take() []Event {
	b.mu.Lock()
	defer b.mu.Unlock()
	out := b.queue
	b.queue = nil
	return out
}

type Engine struct {
	mu     sync.Mutex
	dir    string
	python string
	env    []string
	in     io.WriteCloser
	cmd    *exec.Cmd
	boxes  map[int64]*box
	config map[string]any
}

func NewEngine(dir string) *Engine {
	return &Engine{dir: dir, python: "python3", boxes: map[int64]*box{}}
}

func (e *Engine) Dir() string { return e.dir }

func (e *Engine) Listen(ready chan struct{}, id int64) (func() []Event, func()) {
	b := &box{ready: ready}
	e.mu.Lock()
	e.boxes[id] = b
	e.mu.Unlock()
	return b.take, func() {
		e.mu.Lock()
		if e.boxes[id] == b {
			delete(e.boxes, id)
		}
		e.mu.Unlock()
	}
}

func (e *Engine) Configure(config map[string]any) error {
	e.mu.Lock()
	e.config = config
	running := e.cmd != nil
	e.mu.Unlock()
	if !running {
		return nil
	}
	return e.Send(e.configOrder(config))
}

func (e *Engine) configOrder(config map[string]any) map[string]any {
	order := map[string]any{"op": "config"}
	for k, v := range config {
		order[k] = v
	}
	return order
}

func (e *Engine) Send(order map[string]any) error {
	raw, err := json.Marshal(order)
	if err != nil {
		return err
	}
	e.mu.Lock()
	defer e.mu.Unlock()
	if e.cmd == nil {
		if err := e.start(); err != nil {
			return err
		}
	}
	if _, err := e.in.Write(append(raw, '\n')); err != nil {
		return ErrGone
	}
	return nil
}

func (e *Engine) start() error {
	if err := os.MkdirAll(e.dir, 0o700); err != nil {
		return err
	}
	cmd := exec.Command(e.python, "-I", "-c", script, e.dir)
	cmd.Env = append(os.Environ(), e.env...)
	in, err := cmd.StdinPipe()
	if err != nil {
		return err
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	var errs bytes.Buffer
	cmd.Stderr = &limited{b: &errs, left: 64 << 10}
	if err := cmd.Start(); err != nil {
		return ErrMissing
	}
	lines := bufio.NewReaderSize(out, 1<<20)
	first, err := lines.ReadBytes('\n')
	var ready Event
	if err != nil || json.Unmarshal(first, &ready) != nil || ready.Ev != "ready" {
		in.Close()
		_ = cmd.Wait()
		if strings.Contains(errs.String(), "libtorrent") {
			return ErrMissing
		}
		return ErrGone
	}
	e.cmd, e.in = cmd, in
	if e.config != nil {
		raw, _ := json.Marshal(e.configOrder(e.config))
		if _, err := in.Write(append(raw, '\n')); err != nil {
			return ErrGone
		}
	}
	go e.read(cmd, lines)
	return nil
}

func (e *Engine) read(cmd *exec.Cmd, lines *bufio.Reader) {
	for {
		raw, err := lines.ReadBytes('\n')
		if len(raw) > 0 {
			var ev Event
			if json.Unmarshal(raw, &ev) == nil {
				e.deliver(ev)
			}
		}
		if err != nil {
			break
		}
	}
	_ = cmd.Wait()
	e.mu.Lock()
	if e.cmd == cmd {
		e.cmd, e.in = nil, nil
	}
	boxes := make([]*box, 0, len(e.boxes))
	for _, b := range e.boxes {
		boxes = append(boxes, b)
	}
	e.mu.Unlock()
	for _, b := range boxes {
		b.push(Event{Ev: "gone"})
	}
}

func (e *Engine) deliver(ev Event) {
	e.mu.Lock()
	defer e.mu.Unlock()
	if ev.Ev == "stats" {
		for i := range ev.Jobs {
			if b := e.boxes[ev.Jobs[i].ID]; b != nil {
				s := ev.Jobs[i]
				b.push(Event{Ev: "stat", ID: s.ID, Stat: &s})
			}
		}
		return
	}
	if b := e.boxes[ev.ID]; b != nil {
		b.push(ev)
	}
}

func (e *Engine) Close() {
	e.mu.Lock()
	cmd, in := e.cmd, e.in
	e.mu.Unlock()
	if cmd == nil {
		return
	}
	_, _ = in.Write([]byte("{\"op\":\"quit\"}\n"))
	in.Close()
	done := make(chan struct{})
	go func() {
		for {
			e.mu.Lock()
			gone := e.cmd != cmd
			e.mu.Unlock()
			if gone {
				close(done)
				return
			}
			time.Sleep(20 * time.Millisecond)
		}
	}()
	select {
	case <-done:
	case <-time.After(10 * time.Second):
		_ = cmd.Process.Kill()
	}
}

type limited struct {
	b    *bytes.Buffer
	left int
}

func (l *limited) Write(p []byte) (int, error) {
	if l.left > 0 {
		n := min(len(p), l.left)
		l.b.Write(p[:n])
		l.left -= n
	}
	return len(p), nil
}
