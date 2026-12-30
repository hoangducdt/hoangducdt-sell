package ipc

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func serve(t *testing.T) (*Server, string) {
	t.Helper()
	p := filepath.Join(t.TempDir(), "run", "hoangducdt", "onedrive.sock")
	s := &Server{Path: p, Handle: func(_ context.Context, r Request) (any, error) {
		switch r.Cmd {
		case "status":
			return map[string]any{"state": "ok"}, nil
		case "echo":
			return r.Path, nil
		}
		return nil, errors.New("unknown command " + r.Cmd)
	}}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- s.Serve(ctx) }()
	t.Cleanup(func() { cancel(); <-done })
	for i := 0; i < 100; i++ {
		if _, err := os.Stat(p); err == nil {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	return s, p
}

func TestRequests(t *testing.T) {
	_, p := serve(t)
	fi, err := os.Stat(p)
	if err != nil || fi.Mode().Perm() != 0o600 {
		t.Fatalf("socket %v %v", fi, err)
	}
	if di, _ := os.Stat(filepath.Dir(p)); di.Mode().Perm() != 0o700 {
		t.Fatal("dir mode")
	}
	ctx := context.Background()
	res, err := Call(ctx, p, Request{Cmd: "status"})
	if err != nil || !strings.Contains(string(res), `"state":"ok"`) {
		t.Fatalf("%s %v", res, err)
	}
	if res, _ := Call(ctx, p, Request{Cmd: "echo", Path: "/x y"}); string(res) != `"/x y"` {
		t.Fatalf("%s", res)
	}
	if _, err := Call(ctx, p, Request{Cmd: "nope"}); err == nil || !strings.Contains(err.Error(), "unknown command") {
		t.Fatal(err)
	}
	s2 := &Server{Path: p, Handle: func(context.Context, Request) (any, error) { return nil, nil }}
	if err := s2.Serve(ctx); err == nil || !strings.Contains(err.Error(), "in use") {
		t.Fatalf("second server: %v", err)
	}
}

func TestSubscribeAndBadInput(t *testing.T) {
	s, p := serve(t)
	c, err := net.Dial("unix", p)
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	sc := bufio.NewScanner(c)
	_, _ = c.Write([]byte("not json\n"))
	sc.Scan()
	if !strings.Contains(sc.Text(), `"ok":false`) {
		t.Fatalf("bad input: %s", sc.Text())
	}
	_, _ = c.Write([]byte(`{"id":7,"cmd":"subscribe"}` + "\n"))
	sc.Scan()
	if sc.Text() != `{"id":7,"ok":true}` {
		t.Fatalf("subscribe: %s", sc.Text())
	}
	time.Sleep(20 * time.Millisecond)
	s.Publish("transfer", map[string]any{"name": "a.txt", "done": 5, "total": 10})
	sc.Scan()
	var ev map[string]any
	_ = json.Unmarshal(sc.Bytes(), &ev)
	if ev["event"] != "transfer" || ev["name"] != "a.txt" || ev["done"] != float64(5) {
		t.Fatalf("event %s", sc.Text())
	}
	_, _ = c.Write([]byte(`{"id":"s","cmd":"status"}` + "\n"))
	sc.Scan()
	if !strings.Contains(sc.Text(), `"id":"s"`) {
		t.Fatalf("%s", sc.Text())
	}
}

func TestStaleSocketReplacedAndNoDaemon(t *testing.T) {
	p := filepath.Join(t.TempDir(), "s.sock")
	if err := os.WriteFile(p, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := Call(context.Background(), p, Request{Cmd: "status"}); err == nil || !strings.Contains(err.Error(), "not running") {
		t.Fatal(err)
	}
	s := &Server{Path: p, Handle: func(context.Context, Request) (any, error) { return "x", nil }}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- s.Serve(ctx) }()
	time.Sleep(50 * time.Millisecond)
	if res, err := Call(context.Background(), p, Request{Cmd: "status"}); err != nil || string(res) != `"x"` {
		t.Fatalf("%s %v", res, err)
	}
	cancel()
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(p); !os.IsNotExist(err) {
		t.Fatal("socket left after stop")
	}
}

func TestPathOf(t *testing.T) {
	if p, err := PathOf(func(string) string { return "/run/user/1000" }, "onedrive"); err != nil || p != "/run/user/1000/hoangducdt/onedrive.sock" {
		t.Fatal(p, err)
	}
	if _, err := PathOf(func(string) string { return "" }, "onedrive"); err == nil {
		t.Fatal("no runtime dir")
	}
}

func TestSlowHandlerDoesNotBlockStatus(t *testing.T) {
	release := make(chan struct{})
	defer close(release)
	p := filepath.Join(t.TempDir(), "run", "hoangducdt", "onedrive.sock")
	s := &Server{Path: p, Handle: func(ctx context.Context, r Request) (any, error) {
		if r.Cmd == "slow" {
			select {
			case <-release:
			case <-ctx.Done():
			}
		}
		return r.Cmd, nil
	}}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- s.Serve(ctx) }()
	defer func() { cancel(); <-done }()
	var c net.Conn
	var err error
	for i := 0; i < 100; i++ {
		if c, err = net.Dial("unix", p); err == nil {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	_, _ = c.Write([]byte(`{"id":1,"cmd":"slow"}` + "\n" + `{"id":2,"cmd":"status"}` + "\n"))
	_ = c.SetReadDeadline(time.Now().Add(2 * time.Second))
	line, err := bufio.NewReader(c).ReadBytes('\n')
	if err != nil {
		t.Fatalf("status held back by a slow command: %v", err)
	}
	var resp Response
	_ = json.Unmarshal(line, &resp)
	if resp.ID != float64(2) {
		t.Fatalf("%s", line)
	}
}

func TestStoppingDoesNotWaitForAnIdleWindow(t *testing.T) {
	p := filepath.Join(t.TempDir(), "run", "hoangducdt", "onedrive.sock")
	s := &Server{Path: p, Handle: func(context.Context, Request) (any, error) { return nil, nil }}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- s.Serve(ctx) }()
	var c net.Conn
	for i := 0; i < 100 && c == nil; i++ {
		c, _ = net.Dial("unix", p)
		time.Sleep(10 * time.Millisecond)
	}
	if c == nil {
		t.Fatal("no socket")
	}
	defer c.Close()
	time.Sleep(50 * time.Millisecond)
	cancel()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("the daemon waits for a window that sends nothing")
	}
}
