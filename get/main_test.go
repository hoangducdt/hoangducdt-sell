package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"math/rand"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestMain(m *testing.M) {
	if len(os.Args) > 1 && !strings.HasPrefix(os.Args[1], "-test.") {
		main()
		return
	}
	os.Exit(m.Run())
}

type window struct {
	in    io.WriteCloser
	lines chan map[string]any
	cmd   *exec.Cmd
}

func (w *window) say(x map[string]any) { json.NewEncoder(w.in).Encode(x) }

func (w *window) wait(t *testing.T, what string, ok func(map[string]any) bool) map[string]any {
	t.Helper()
	end := time.After(15 * time.Second)
	for {
		select {
		case m, more := <-w.lines:
			if !more {
				t.Fatal("closed before: " + what)
			}
			if ok(m) {
				return m
			}
		case <-end:
			t.Fatal("never: " + what)
		}
	}
}

func windowFor(t *testing.T, env []string) *window {
	t.Helper()
	return windowOf(t, os.Args[0], env)
}

func windowOf(t *testing.T, program string, env []string) *window {
	t.Helper()
	w := &window{cmd: exec.Command(program, "talk"), lines: make(chan map[string]any, 4096)}
	w.cmd.Env = env
	w.in, _ = w.cmd.StdinPipe()
	out, _ := w.cmd.StdoutPipe()
	if err := w.cmd.Start(); err != nil {
		t.Fatal(err)
	}
	go func() {
		s := bufio.NewScanner(out)
		for s.Scan() {
			var m map[string]any
			json.Unmarshal(s.Bytes(), &m)
			w.lines <- m
		}
		close(w.lines)
	}()
	return w
}

func servicePid(t *testing.T, state string) int {
	t.Helper()
	procs, _ := filepath.Glob("/proc/[0-9]*/environ")
	for _, p := range procs {
		env, _ := os.ReadFile(p)
		line, _ := os.ReadFile(filepath.Join(filepath.Dir(p), "cmdline"))
		if bytes.Contains(env, []byte("XDG_STATE_HOME="+state+"\x00")) && bytes.HasSuffix(line, []byte("\x00serve\x00")) {
			var pid int
			for _, c := range filepath.Base(filepath.Dir(p)) {
				pid = pid*10 + int(c-'0')
			}
			return pid
		}
	}
	return 0
}

func job(m map[string]any) map[string]any {
	l, _ := m["jobs"].([]any)
	if len(l) == 0 {
		return map[string]any{}
	}
	return l[0].(map[string]any)
}

func TestKilledInTheMiddleThenOpenedAgain(t *testing.T) {
	data := make([]byte, 6<<20)
	rand.New(rand.NewSource(1)).Read(data)
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("ETag", `"a"`)
		http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(data))
	}))
	defer s.Close()
	root := t.TempDir()
	run, _ := os.MkdirTemp("", "sg")
	defer os.RemoveAll(run)
	bin := filepath.Join(root, "bin")
	os.Mkdir(bin, 0o755)
	os.WriteFile(filepath.Join(bin, "notify-send"), []byte("#!/bin/sh\nprintf '%s\\n' \"$@\" >> \""+root+"/told\"\n"), 0o755)
	os.WriteFile(filepath.Join(bin, "xdg-user-dir"), []byte("#!/bin/sh\necho \""+root+"/Tải về\"\n"), 0o755)
	state := filepath.Join(root, "state")
	env := []string{"SELL_GET_AS_ITSELF=1", "HOME=" + root, "XDG_STATE_HOME=" + state, "XDG_RUNTIME_DIR=" + run, "PATH=" + bin + ":/usr/bin:/bin", "GOCOVERDIR=" + root}
	w := windowFor(t, env)
	w.say(map[string]any{"op": "set", "limit": 2 << 20, "words": map[string]string{"done": "Đã tải xong"}})
	w.say(map[string]any{"op": "add", "url": s.URL + "/a&b.bin"})
	w.wait(t, "a megabyte", func(m map[string]any) bool { g, _ := job(m)["got"].(float64); return m["ev"] == "tick" && g > 1<<20 })
	w.say(map[string]any{"op": "first", "id": 1})
	time.Sleep(300 * time.Millisecond)
	pid := servicePid(t, state)
	if pid == 0 {
		t.Fatal("no service")
	}
	syscall.Kill(pid, syscall.SIGKILL)
	w.in.Close()
	w.cmd.Wait()

	w = windowFor(t, env)
	w.say(map[string]any{"op": "list"})
	m := w.wait(t, "the list", func(m map[string]any) bool { return m["ev"] == "jobs" })
	if g, _ := job(m)["got"].(float64); g < 1<<20 {
		t.Fatalf("started over: %v", job(m))
	}
	w.say(map[string]any{"op": "set", "limit": 0})
	w.wait(t, "done", func(m map[string]any) bool { return m["ev"] == "jobs" && job(m)["state"] == "done" })
	got, _ := os.ReadFile(filepath.Join(root, "Tải về", "a&b.bin"))
	if !bytes.Equal(got, data) {
		t.Fatal("not the same file")
	}
	time.Sleep(200 * time.Millisecond)
	if told, _ := os.ReadFile(filepath.Join(root, "told")); !strings.Contains(string(told), "--\nĐã tải xong\na&amp;b.bin\n") {
		t.Fatalf("told %q", told)
	}
	w.say(map[string]any{"op": "nonsense"})
	w.wait(t, "a refusal", func(m map[string]any) bool { return m["ev"] == "refused" })
	w.in.Close()
	w.cmd.Wait()
	out, err := exec.Command("env", append([]string{"-i"}, append(env, os.Args[0], "add", "file:///etc/passwd")...)...).CombinedOutput()
	if err == nil || !strings.Contains(string(out), "link: file:///etc/passwd") {
		t.Fatalf("%v %s", err, out)
	}
	for end := time.Now().Add(12 * time.Second); servicePid(t, state) != 0; time.Sleep(100 * time.Millisecond) {
		if time.Now().After(end) {
			t.Fatal("the service stays with nothing to do")
		}
	}
}

func TestAnUpdateTakesOverTheRunningServiceAndItsDownloads(t *testing.T) {
	data := make([]byte, 5<<20)
	rand.New(rand.NewSource(2)).Read(data)
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("ETag", `"b"`)
		http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(data))
	}))
	defer s.Close()
	root := t.TempDir()
	run, _ := os.MkdirTemp("", "sg")
	defer os.RemoveAll(run)
	state := filepath.Join(root, "state")
	program := filepath.Join(root, "sell-get")
	body, err := os.ReadFile(os.Args[0])
	if err != nil {
		t.Fatal(err)
	}
	install := func() os.FileInfo {
		if err := os.WriteFile(program+".new", body, 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.Rename(program+".new", program); err != nil {
			t.Fatal(err)
		}
		info, _ := os.Stat(program)
		return info
	}
	install()
	env := []string{"SELL_GET_AS_ITSELF=1", "HOME=" + root, "XDG_STATE_HOME=" + state, "XDG_RUNTIME_DIR=" + run, "PATH=/usr/bin:/bin", "GOCOVERDIR=" + root}
	w := windowOf(t, program, env)
	w.say(map[string]any{"op": "set", "limit": 1 << 20})
	w.say(map[string]any{"op": "add", "url": s.URL + "/a.bin", "dir": root})
	w.wait(t, "a first part", func(m map[string]any) bool { g, _ := job(m)["got"].(float64); return m["ev"] == "tick" && g > 1<<19 })
	fresh := install()
	w.in.Close()
	w.cmd.Wait()
	for end := time.Now().Add(10 * time.Second); ; time.Sleep(50 * time.Millisecond) {
		if pid := servicePid(t, state); pid != 0 {
			if now, err := os.Stat(filepath.Join("/proc", strconv.Itoa(pid), "exe")); err == nil && os.SameFile(now, fresh) {
				break
			}
		}
		if time.Now().After(end) {
			t.Fatal("the old service stays after the update")
		}
	}
	w = windowOf(t, program, env)
	w.say(map[string]any{"op": "set", "limit": 0})
	w.wait(t, "done", func(m map[string]any) bool { return m["ev"] == "jobs" && job(m)["state"] == "done" })
	if got, _ := os.ReadFile(filepath.Join(root, "a.bin")); !bytes.Equal(got, data) {
		t.Fatal("not the same file")
	}
	w.in.Close()
	w.cmd.Wait()
	if pid := servicePid(t, state); pid != 0 {
		syscall.Kill(pid, syscall.SIGTERM)
	}
}

func TestNobodyIsServedOnceTheServiceIsShuttingDown(t *testing.T) {
	h := &hub{conns: map[chan []byte]net.Conn{}}
	ours, theirs := net.Pipe()
	go h.serve(ours)
	for end := time.Now().Add(5 * time.Second); ; time.Sleep(5 * time.Millisecond) {
		h.mu.Lock()
		n := len(h.conns)
		h.mu.Unlock()
		if n == 1 || time.Now().After(end) {
			break
		}
	}
	h.shut()
	late, other := net.Pipe()
	go h.serve(late)
	for _, c := range []net.Conn{theirs, other} {
		c.SetReadDeadline(time.Now().Add(5 * time.Second))
		if _, err := c.Read(make([]byte, 1)); !errors.Is(err, io.EOF) {
			t.Fatalf("still open: %v", err)
		}
	}
}
