package main

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"testing"
	"time"

	"golang.org/x/sys/unix"
	"sell-files/internal/cloud"
	"sell-files/internal/ops"
	"sell-files/internal/paths"
)

type rig struct {
	t   *testing.T
	in  io.WriteCloser
	out chan map[string]any
	end chan struct{}

	early []map[string]any
}

func start(t *testing.T) *rig {
	t.Setenv("XDG_CACHE_HOME", t.TempDir())
	inR, inW := io.Pipe()
	outR, outW := io.Pipe()
	r := &rig{t: t, in: inW, out: make(chan map[string]any, 1000), end: make(chan struct{})}
	s := newServer(outW)
	go func() { s.serve(inR); s.stop(); outW.Close(); close(r.end) }()
	go func() {
		sc := bufio.NewScanner(outR)
		sc.Buffer(nil, 16<<20)
		for sc.Scan() {
			m := map[string]any{}
			if json.Unmarshal(sc.Bytes(), &m) == nil {
				r.out <- m
			}
		}
	}()
	return r
}

func (r *rig) ask(m map[string]any) {
	b, _ := json.Marshal(m)
	_, _ = r.in.Write(append(b, '\n'))
}

func (r *rig) until(ev string) map[string]any {
	r.t.Helper()
	for i, m := range r.early {
		if m["ev"] == ev {
			r.early = slices.Delete(r.early, i, i+1)
			return m
		}
	}
	for {
		select {
		case m := <-r.out:
			if m["ev"] == ev {
				return m
			}
			if m["ev"] == "error" {
				r.t.Fatal(m)
			}
			r.early = append(r.early, m)
		case <-time.After(5 * time.Second):
			r.t.Fatal("no ", ev)
		}
	}
}

func TestUntilKeepsEventsThatCameEarly(t *testing.T) {
	r := &rig{t: t, out: make(chan map[string]any, 2)}
	r.out <- map[string]any{"ev": "changed"}
	r.out <- map[string]any{"ev": "done"}
	r.until("done")
	r.until("changed")
}

func TestConversation(t *testing.T) {
	d := t.TempDir()
	odd := filepath.Join(d, "a\xff b")
	_ = os.WriteFile(odd, []byte("new"), 0o600)
	_ = os.Mkdir(filepath.Join(d, "to"), 0o700)
	_ = os.WriteFile(filepath.Join(d, "to", "a\xff b"), []byte("old"), 0o600)
	r := start(t)
	r.ask(map[string]any{"op": "watch", "dirs": []string{paths.Encode(filepath.Join(d, "to"))}})
	r.ask(map[string]any{"id": 1, "op": "list", "dir": paths.Encode(d)})
	list := r.until("list")["entries"].([]any)
	from := list[0].(map[string]any)["p"].(string)
	if from != paths.Encode(odd) {
		t.Fatal(from)
	}
	r.ask(map[string]any{"id": 2, "op": "copy", "src": []string{from}, "dir": paths.Encode(filepath.Join(d, "to"))})
	if c := r.until("clash"); c["id"] != 2.0 || c["replace"] != true || c["folder"] != false {
		t.Fatal(c)
	}
	r.ask(map[string]any{"id": 2, "op": "answer", "do": "replace"})
	if e := r.until("done"); e["cancelled"] != false || len(e["failed"].([]any)) != 0 {
		t.Fatal(e)
	}
	if b, _ := os.ReadFile(filepath.Join(d, "to", "a\xff b")); string(b) != "new" {
		t.Fatal(string(b))
	}
	r.until("changed")
	r.ask(map[string]any{"id": 3, "op": "copy", "src": []string{from}, "dir": paths.Encode(filepath.Join(d, "to"))})
	r.until("clash")
	r.in.Close()
	select {
	case <-r.end:
	case <-time.After(5 * time.Second):
		t.Fatal("still running after the window closed")
	}
}

func TestBadRequestsAnswerWithACode(t *testing.T) {
	r := start(t)
	defer r.in.Close()
	for _, q := range []string{`{"id":1,"op":"list"}`, `{"id":1,"op":"list","dir":"rel"}`, `{"id":1,"op":"copy","dir":"/tmp"}`, `{"id":1,"op":"what"}`, `nope`, `{"id":1,"op":"list","dir":"/no/such"}`} {
		_, _ = io.WriteString(r.in, q+"\n")
		if m := <-r.out; m["ev"] != "error" || m["code"] == "" {
			t.Errorf("%s: %v", q, m)
		}
	}
}

func TestCloudKeepFreeAndLink(t *testing.T) {
	d := t.TempDir()
	f := filepath.Join(d, "a b.txt")
	plain := filepath.Join(d, "plain.txt")
	_ = os.WriteFile(f, []byte("x"), 0o600)
	_ = os.WriteFile(plain, []byte("x"), 0o600)
	if err := unix.Setxattr(f, cloud.State, []byte("available"), 0); err != nil {
		t.Skip("no user xattrs here: ", err)
	}
	run := t.TempDir()
	t.Setenv("XDG_RUNTIME_DIR", run)
	_ = os.MkdirAll(filepath.Join(run, "hoangducdt"), 0o700)
	l, err := net.Listen("unix", filepath.Join(run, "hoangducdt", "onedrive.sock"))
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	go func() {
		c, err := l.Accept()
		if err != nil {
			return
		}
		defer c.Close()
		_, _ = bufio.NewReader(c).ReadBytes('\n')
		_, _ = c.Write([]byte(`{"ok":true,"result":{"url":"https://example.org/v"}}` + "\n"))
	}()
	r := start(t)
	defer r.in.Close()
	r.ask(map[string]any{"id": 1, "op": "cloud", "do": "pin", "src": []string{paths.Encode(f), paths.Encode(plain)}})
	e := r.until("done")
	failed := e["failed"].([]any)
	if e["op"] != "cloud" || e["do"] != "pin" || len(failed) != 1 || failed[0].(map[string]any)["code"] != "notcloud" {
		t.Fatal(e)
	}
	if _, kept := cloud.Read(f); !kept {
		t.Fatal("not kept")
	}
	r.ask(map[string]any{"id": 2, "op": "cloud", "do": "web", "path": paths.Encode(f)})
	if m := r.until("link"); m["id"] != 2.0 || m["url"] != "https://example.org/v" || m["do"] != "web" {
		t.Fatal(m)
	}
}

func TestCloudStatusOfTheDriveBeingViewed(t *testing.T) {
	run := t.TempDir()
	t.Setenv("XDG_RUNTIME_DIR", run)
	_ = os.MkdirAll(filepath.Join(run, "hoangducdt"), 0o700)
	l, err := net.Listen("unix", filepath.Join(run, "hoangducdt", "onedrive.sock"))
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	go func() {
		c, err := l.Accept()
		if err != nil {
			return
		}
		defer c.Close()
		_, _ = bufio.NewReader(c).ReadBytes('\n')
		_, _ = c.Write([]byte(`{"ok":true,"result":{"state":"paused"}}` + "\n"))
	}()
	r := start(t)
	defer r.in.Close()
	r.ask(map[string]any{"id": 7, "op": "cloud", "do": "status", "path": paths.Encode(t.TempDir())})
	m := r.until("cloudstate")
	if m["id"] != 7.0 || m["status"].(map[string]any)["state"] != "paused" {
		t.Fatal(m)
	}
	_ = l.Close()
	r.ask(map[string]any{"id": 8, "op": "cloud", "do": "status", "path": paths.Encode(t.TempDir())})
	if m := r.until("cloudstate"); m["id"] != 8.0 || m["status"] != nil {
		t.Fatal("a drive that is not running must come back without a status", m)
	}
}

func TestPortalNeedsTheChooserScript(t *testing.T) {
	if code := portalMain([]string{}, io.Discard); code != 2 {
		t.Fatal(code)
	}
	if code := portalMain([]string{"--app", "relative/app.sh"}, io.Discard); code != 2 {
		t.Fatal("the chooser script must be an absolute path", code)
	}
}

func TestLstatSaysAbsentOnlyWhenNothingIsThere(t *testing.T) {
	d := t.TempDir()
	_ = os.WriteFile(filepath.Join(d, "f\xff"), nil, 0o600)
	_ = os.Mkdir(filepath.Join(d, "dir"), 0o700)
	_ = os.Symlink("none", filepath.Join(d, "dead"))
	_ = os.Symlink("dir", filepath.Join(d, "todir"))
	shut := filepath.Join(d, "shut")
	_ = os.Mkdir(shut, 0o700)
	_ = os.Chmod(shut, 0)
	defer os.Chmod(shut, 0o700)
	want := []string{"file", "folder", "file", "none", "error", "error", "folder"}
	if os.Geteuid() == 0 {
		want[4] = "none"
	}
	r := start(t)
	defer r.in.Close()
	r.ask(map[string]any{"id": 7, "op": "lstat", "src": []string{
		paths.Encode(filepath.Join(d, "f\xff")), paths.Encode(filepath.Join(d, "dir")), paths.Encode(filepath.Join(d, "dead")),
		paths.Encode(filepath.Join(d, "new")), paths.Encode(filepath.Join(shut, "x")), paths.Encode(filepath.Join(d, "f\xff", "x")),
		paths.Encode(filepath.Join(d, "todir")),
	}})
	m := r.until("lstat")
	got := []string{}
	for _, k := range m["kinds"].([]any) {
		got = append(got, k.(string))
	}
	if m["id"] != 7.0 || !slices.Equal(got, want) {
		t.Fatalf("%v, want %v", m, want)
	}
}

func TestMoveTakesANameForEachItem(t *testing.T) {
	d := t.TempDir()
	a, b := filepath.Join(d, "a"), filepath.Join(d, "b")
	_ = os.Mkdir(a, 0o700)
	_ = os.Mkdir(b, 0o700)
	src := filepath.Join(a, "x (2)")
	_ = os.WriteFile(src, []byte("mine"), 0o600)
	r := start(t)
	defer r.in.Close()
	r.ask(map[string]any{"id": 1, "op": "move", "src": []string{paths.Encode(src)}, "names": []string{"x%FF"}, "dir": paths.Encode(b)})
	if e := r.until("done"); len(e["failed"].([]any)) != 0 {
		t.Fatal(e)
	}
	if got, _ := os.ReadFile(filepath.Join(b, "x\xff")); string(got) != "mine" {
		t.Fatal("not moved under its own name")
	}
	for _, names := range [][]string{{"a%2Fb"}, {".."}, {""}, {"x", "y"}, {"%"}, {"x/"}, {"/x"}, {"."}} {
		r.ask(map[string]any{"id": 2, "op": "move", "src": []string{paths.Encode(filepath.Join(b, "x\xff"))}, "names": names, "dir": paths.Encode(a)})
		if m := <-r.out; m["ev"] != "error" || m["code"] != "name" {
			t.Errorf("%v: %v", names, m)
		}
	}
}

func TestStampsChangeWhenWhatWasMadeChanges(t *testing.T) {
	d := t.TempDir()
	f, dir := filepath.Join(d, "f"), filepath.Join(d, "dir")
	_ = os.WriteFile(f, []byte("one"), 0o600)
	_ = os.MkdirAll(filepath.Join(dir, "deep"), 0o700)
	_ = os.WriteFile(filepath.Join(dir, "deep", "x"), []byte("x"), 0o600)
	r := start(t)
	defer r.in.Close()
	stamps := func() []any {
		r.ask(map[string]any{"id": 1, "op": "stamps", "src": []string{paths.Encode(f), paths.Encode(dir), paths.Encode(filepath.Join(d, "none"))}})
		return r.until("stamps")["stamps"].([]any)
	}
	first := stamps()
	if first[0] == "" || first[1] == "" || first[2] != "" {
		t.Fatal(first)
	}
	if again := stamps(); !slices.Equal(first, again) {
		t.Fatal("stamps moved by themselves", first, again)
	}
	_ = os.WriteFile(filepath.Join(dir, "deep", "new"), []byte("n"), 0o600)
	if s := stamps(); s[1] == first[1] || s[0] != first[0] {
		t.Fatal("a file added deep inside did not change the folder's stamp")
	}
	_ = os.Remove(f)
	_ = os.WriteFile(f, []byte("one"), 0o600)
	if s := stamps(); s[0] == first[0] {
		t.Fatal("a file swapped for another with the same bytes kept its stamp")
	}
	now := stamps()
	_ = os.Rename(f, f+"x")
	_ = os.Rename(f+"x", f)
	_ = os.WriteFile(filepath.Join(dir, "tmp"), nil, 0o600)
	_ = os.Remove(filepath.Join(dir, "tmp"))
	if s := stamps(); !slices.Equal(s, now) {
		t.Fatal("renaming and back, or a file made and removed again, is not a change to what was made", now, s)
	}
}

func TestAStampOfATreeTooBigToReadWholeIsNoStamp(t *testing.T) {
	d := t.TempDir()
	for i := range 5 {
		_ = os.WriteFile(filepath.Join(d, fmt.Sprint(i)), nil, 0o600)
	}
	if s := stampUpTo(d, 3); s != "" {
		t.Fatal("a stamp of part of the tree passed for the whole", s)
	}
	if s := stampUpTo(d, 10); s == "" {
		t.Fatal("a small tree got no stamp")
	}
}

func TestAPausedCopyWaitsUntilItIsResumedOrCancelled(t *testing.T) {
	d := t.TempDir()
	_ = os.Mkdir(filepath.Join(d, "to"), 0o700)
	src := []string{}
	for i := range 300 {
		p := filepath.Join(d, "f"+strconv.Itoa(i))
		_ = os.WriteFile(p, []byte("x"), 0o600)
		src = append(src, paths.Encode(p))
	}
	_ = os.WriteFile(filepath.Join(d, "to", "f0"), []byte("old"), 0o600)
	r := start(t)
	defer r.in.Close()
	for _, end := range []string{"resume", "cancel"} {
		r.ask(map[string]any{"id": 1, "op": "copy", "src": src, "dir": paths.Encode(filepath.Join(d, "to"))})
		if c := r.until("clash"); c["oldSize"] != 3.0 || c["newSize"] != 1.0 || c["oldTime"].(float64) < 1 {
			t.Fatal(c)
		}
		r.ask(map[string]any{"id": 1, "op": "pause"})
		r.ask(map[string]any{"id": 1, "op": "answer", "do": "skip", "all": true})
		select {
		case m := <-r.out:
			if m["ev"] == "done" {
				t.Fatal("it went on while paused")
			}
		case <-time.After(300 * time.Millisecond):
		}
		r.ask(map[string]any{"id": 1, "op": end})
		if e := r.until("done"); e["cancelled"] != (end == "cancel") {
			t.Fatal(e)
		}
		for i := 1; i < 300; i++ {
			_ = os.Remove(filepath.Join(d, "to", "f"+strconv.Itoa(i)))
		}
	}
}

func TestStopInADialogAlsoFreesWhatIsPaused(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	j := &job{cancel: cancel, answer: make(chan ops.Choice, 1)}
	j.pause(true)
	j.asked(ctx, func() { j.answer <- ops.Choice{Do: ops.Stop} })
	freed := make(chan struct{})
	go func() { j.hold(ctx); close(freed) }()
	select {
	case <-freed:
	case <-time.After(time.Second):
		t.Fatal("still waiting")
	}
}

func TestAClashTellsTheTypeOfBothSides(t *testing.T) {
	d, share := t.TempDir(), t.TempDir()
	t.Setenv("XDG_DATA_HOME", share)
	_ = os.Mkdir(filepath.Join(share, "mime"), 0o700)
	_ = os.WriteFile(filepath.Join(share, "mime", "globs2"), []byte("50:image/png:*.png\n"), 0o600)
	_ = os.Mkdir(filepath.Join(d, "to"), 0o700)
	for _, p := range []string{"a.png", "to/a.png"} {
		_ = os.WriteFile(filepath.Join(d, p), []byte("x"), 0o600)
	}
	r := start(t)
	defer r.in.Close()
	r.ask(map[string]any{"id": 1, "op": "copy", "src": []string{paths.Encode(filepath.Join(d, "a.png"))}, "dir": paths.Encode(filepath.Join(d, "to"))})
	if c := r.until("clash"); c["newMime"] != "image/png" || c["oldMime"] != "image/png" {
		t.Fatal(c)
	}
	r.ask(map[string]any{"id": 1, "op": "answer", "do": "skip"})
	r.until("done")
}
