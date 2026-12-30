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

type Request struct {
	ID      any     `json:"id,omitempty"`
	Cmd     string  `json:"cmd"`
	Path    string  `json:"path,omitempty"`
	For     int64   `json:"for,omitempty"`
	Version string  `json:"version,omitempty"`
	Item    string  `json:"item,omitempty"`
	By      string  `json:"by,omitempty"`
	KBps    int64   `json:"kbps,omitempty"`
	Value   float64 `json:"value,omitempty"`
	Max     int     `json:"max,omitempty"`
}

type Response struct {
	ID     any    `json:"id,omitempty"`
	OK     bool   `json:"ok"`
	Result any    `json:"result,omitempty"`
	Error  string `json:"error,omitempty"`
}

type Handler func(ctx context.Context, r Request) (any, error)

type Server struct {
	Path   string
	Handle Handler

	mu   sync.Mutex
	subs map[chan []byte]bool
}

func PathOf(getenv func(string) string, account string) (string, error) {
	dir := getenv("XDG_RUNTIME_DIR")
	if !filepath.IsAbs(dir) {
		return "", errors.New("ipc: XDG_RUNTIME_DIR is not set")
	}
	return filepath.Join(dir, "hoangducdt", account+".sock"), nil
}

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
	go func() {
		for {
			select {
			case <-ctx.Done():
				c.Close()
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
