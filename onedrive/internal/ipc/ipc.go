// Package ipc is the daemon's control socket: a Unix socket (0600, in a 0700 directory) speaking JSON lines,
// for the shell (Quickshell's Socket) and `sell-onedrive ctl`. A request is {"id": …, "cmd": "…", "path": "…"};
// the answer {"id": …, "ok": true, "result": …} or {"id": …, "ok": false, "error": "…"}. After "subscribe"
// the connection also receives events, one per line: {"event": "…", …}.
package ipc

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// Request is one command.
type Request struct {
	ID   any    `json:"id,omitempty"`
	Cmd  string `json:"cmd"`
	Path string `json:"path,omitempty"`
	For  int64  `json:"for,omitempty"` // pause: seconds, then it takes up again by itself (0: until resumed)
	// openVersion / restoreVersion: which version (an id from versions)
	Version string `json:"version,omitempty"`
	// undelete: which item ("drive/id", as deleted lists it)
	Item string `json:"item,omitempty"`
	// pause: "auto" — the shell's auto-pause (metered network, battery saver), told back in the status
	By string `json:"by,omitempty"`
	// limit: the speed in KB/s (0: none) for Item "upload" / "download" — taken while running (UX-6)
	KBps int64 `json:"kbps,omitempty"`
	// limit: the cache size in GB (Item "cacheGB") or the days a file deleted elsewhere is kept here
	// (Item "keepDays") — taken while running (UX-18)
	Value float64 `json:"value,omitempty"`
	// activity: the most waiting operations listed (what Settings shows: 10, or all) [10] (P5-6)
	Max int `json:"max,omitempty"`
}

// Response answers a Request.
type Response struct {
	ID     any    `json:"id,omitempty"`
	OK     bool   `json:"ok"`
	Result any    `json:"result,omitempty"`
	Error  string `json:"error,omitempty"`
}

// Handler runs a command ("subscribe" is the server's own).
type Handler func(ctx context.Context, r Request) (any, error)

// Server serves the socket.
type Server struct {
	Path   string
	Handle Handler

	mu   sync.Mutex
	subs map[chan []byte]bool
}

// DefaultPath is $XDG_RUNTIME_DIR/hoangducdt/onedrive.sock.
func DefaultPath(getenv func(string) string) (string, error) { return PathOf(getenv, "onedrive") }

// PathOf is an account's socket (config.PathsOf).
func PathOf(getenv func(string) string, account string) (string, error) {
	dir := getenv("XDG_RUNTIME_DIR")
	if !filepath.IsAbs(dir) {
		return "", errors.New("ipc: XDG_RUNTIME_DIR is not set")
	}
	return filepath.Join(dir, "hoangducdt", account+".sock"), nil
}

// Serve listens until ctx ends. A socket file left by a daemon that died is replaced; one a live daemon
// answers on is an error.
func (s *Server) Serve(ctx context.Context) error {
	if err := os.MkdirAll(filepath.Dir(s.Path), 0o700); err != nil {
		return err
	}
	if c, err := net.Dial("unix", s.Path); err == nil {
		c.Close()
		return fmt.Errorf("ipc: %s is in use by another daemon", s.Path)
	}
	_ = os.Remove(s.Path)
	l, err := net.Listen("unix", s.Path)
	if err != nil {
		return err
	}
	if err := os.Chmod(s.Path, 0o600); err != nil {
		l.Close()
		return err
	}
	go func() {
		<-ctx.Done()
		l.Close()
	}()
	defer os.Remove(s.Path)
	var wg sync.WaitGroup
	defer wg.Wait()
	for {
		c, err := l.Accept()
		if err != nil {
			if ctx.Err() != nil {
				return nil
			}
			return err
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			s.conn(ctx, c)
		}()
	}
}

func (s *Server) conn(ctx context.Context, c net.Conn) {
	defer c.Close()
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	out := make(chan []byte, 256)
	var wmu sync.Mutex
	send := func(b []byte) bool {
		wmu.Lock()
		defer wmu.Unlock()
		_ = c.SetWriteDeadline(time.Now().Add(5 * time.Second))
		_, err := c.Write(append(b, '\n'))
		return err == nil
	}
	subscribed := false
	defer func() {
		if subscribed {
			s.mu.Lock()
			delete(s.subs, out)
			s.mu.Unlock()
		}
	}()
	go func() { // events, for a subscribed connection
		for {
			select {
			case <-ctx.Done():
				return
			case b := <-out:
				if !send(b) {
					cancel()
					c.Close()
					return
				}
			}
		}
	}()
	// each command on its own (answered by its id): a slow one — freeing a big folder, opening a version —
	// does not hold back the status the shell polls (audit 6.159.10 F-19); a few at a time per connection
	slots := make(chan struct{}, 8)
	var running sync.WaitGroup
	defer running.Wait()
	sc := bufio.NewScanner(c)
	sc.Buffer(make([]byte, 64<<10), 64<<10)
	for sc.Scan() {
		var r Request
		var resp Response
		if err := json.Unmarshal(sc.Bytes(), &r); err != nil {
			resp = Response{Error: "bad request: " + err.Error()}
		} else {
			resp.ID = r.ID
			if r.Cmd != "subscribe" {
				select {
				case slots <- struct{}{}:
				case <-ctx.Done():
					return
				}
				running.Add(1)
				go func() {
					defer func() { <-slots; running.Done() }()
					if res, err := s.Handle(ctx, r); err != nil {
						resp.Error = err.Error()
					} else {
						resp.OK, resp.Result = true, res
					}
					b, _ := json.Marshal(resp)
					if !send(b) {
						cancel()
						c.Close()
					}
				}()
				continue
			}
			{
				if !subscribed {
					subscribed = true
					s.mu.Lock()
					if s.subs == nil {
						s.subs = map[chan []byte]bool{}
					}
					s.subs[out] = true
					s.mu.Unlock()
				}
				resp.OK = true
			}
		}
		b, _ := json.Marshal(resp)
		if !send(b) {
			return
		}
	}
}

// Publish sends an event to every subscriber; a subscriber too slow to keep up misses it (never blocks).
func (s *Server) Publish(event string, fields map[string]any) {
	m := map[string]any{"event": event}
	for k, v := range fields {
		m[k] = v
	}
	b, err := json.Marshal(m)
	if err != nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for ch := range s.subs {
		select {
		case ch <- b:
		default:
		}
	}
}

// Call sends one request to the daemon at path and returns its result.
func Call(ctx context.Context, path string, r Request) (json.RawMessage, error) {
	var d net.Dialer
	c, err := d.DialContext(ctx, "unix", path)
	if err != nil {
		return nil, fmt.Errorf("ipc: the daemon is not running (%w)", err)
	}
	defer c.Close()
	if dl, ok := ctx.Deadline(); ok {
		_ = c.SetDeadline(dl)
	}
	b, _ := json.Marshal(r)
	if _, err := c.Write(append(b, '\n')); err != nil {
		return nil, err
	}
	sc := bufio.NewScanner(c)
	sc.Buffer(make([]byte, 1<<20), 16<<20)
	if !sc.Scan() {
		return nil, errors.Join(errors.New("ipc: no answer"), sc.Err())
	}
	var resp struct {
		OK     bool            `json:"ok"`
		Result json.RawMessage `json:"result"`
		Error  string          `json:"error"`
	}
	if err := json.Unmarshal(sc.Bytes(), &resp); err != nil {
		return nil, err
	}
	if !resp.OK {
		return nil, errors.New(resp.Error)
	}
	return resp.Result, nil
}
