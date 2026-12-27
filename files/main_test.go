package main

import (
	"bufio"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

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
