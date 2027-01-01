package queue

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"sell-get/internal/fetch"
)

type server struct {
	data   []byte
	hold   atomic.Bool
	status atomic.Int32
	inside atomic.Int32
	most   atomic.Int32
}

func (s *server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if c := s.status.Load(); c != 0 {
		w.WriteHeader(int(c))
		return
	}
	n := s.inside.Add(1)
	defer s.inside.Add(-1)
	s.most.Store(max(s.most.Load(), n))
	w.Header().Set("ETag", `"a"`)
	if s.hold.Load() {
		w.Header().Set("Content-Length", "1000000")
		w.Write(s.data[:1000])
		w.(http.Flusher).Flush()
		for s.hold.Load() && r.Context().Err() == nil {
			time.Sleep(2 * time.Millisecond)
		}
		return
	}
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(s.data))
}

func open(t *testing.T, path, dir string) *Queue {
	t.Helper()
	q, err := Open(path, dir, fetch.Tuning{Backoff: time.Millisecond, Tries: 2})
	if err != nil {
		t.Fatal(err)
	}
	q.Again = 30 * time.Millisecond
	return q
}

func until(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for end := time.Now().Add(5 * time.Second); time.Now().Before(end); time.Sleep(2 * time.Millisecond) {
		if ok() {
			return
		}
	}
	t.Fatal("never: " + what)
}

func state(q *Queue, id int64) string {
	jobs, _ := q.List()
	for _, j := range jobs {
		if j.ID == id {
			return j.State
		}
	}
	return ""
}

func setup(t *testing.T) (*server, string, string, *Queue) {
	s := &server{data: bytes.Repeat([]byte("sell"), 250000)}
	h := httptest.NewServer(s)
	dir := t.TempDir()
	path := filepath.Join(t.TempDir(), "get", "jobs.json")
	q := open(t, path, dir)
	t.Cleanup(func() { s.hold.Store(false); q.Close(); h.Close() })
	return s, h.URL, path, q
}

func TestOnlySoManyAtOnceThenTheNextOne(t *testing.T) {
	s, link, _, q := setup(t)
	s.hold.Store(true)
	q.Set(func(x *Settings) { x.Active = 2; x.Parts = 1 })
	var ids []int64
	for _, n := range []string{"/a", "/b", "/c"} {
		id, err := q.Add(link+n, "", "", "")
		if err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	until(t, "two running", func() bool { return s.inside.Load() == 2 })
	if state(q, ids[2]) != Queued {
		t.Fatal(state(q, ids[2]))
	}
	if s.most.Load() > 2 {
		t.Fatal(s.most.Load())
	}
	q.Pause(ids[0])
	until(t, "the third one takes the place", func() bool { return state(q, ids[2]) == Running && s.inside.Load() == 2 })
	if state(q, ids[0]) != Paused {
		t.Fatal(state(q, ids[0]))
	}
	q.Resume(ids[0])
	s.hold.Store(false)
	for _, id := range ids {
		until(t, "all done", func() bool { return state(q, id) == Done })
	}
}

func TestRefusals(t *testing.T) {
	s, link, _, q := setup(t)
	s.hold.Store(true)
	id, _ := q.Add(link+"/a", "", "", "")
	for _, c := range []struct {
		link, dir, hash string
		want            error
	}{{"file:///etc/passwd", "", "", ErrLink}, {link + "/a", "", "", ErrTwice}, {link + "/b", "relative", "", ErrDir}, {link + "/b", "/proc/x", "", ErrDir}, {link + "/b", "", "12", ErrHash}} {
		if _, err := q.Add(c.link, c.dir, "", c.hash); err != c.want {
			t.Errorf("%v: %v", c, err)
		}
	}
	if q.Pause(99) != ErrNone || q.Relink(id, "javascript:1") != ErrLink {
		t.Error("ids and links")
	}
}

func TestRemovingLeavesNothingUnfinished(t *testing.T) {
	s, link, _, q := setup(t)
	s.hold.Store(true)
	id, _ := q.Add(link+"/a", "", "", "")
	_, set := q.List()
	files := func() int { l, _ := os.ReadDir(set.Dir); return len(l) }
	until(t, "started", func() bool { return files() == 1 })
	q.Remove(id)
	until(t, "cleaned", func() bool { return files() == 0 })
	id, _ = q.Add(link+"/a", "", "", "")
	until(t, "started again", func() bool { return files() == 1 })
	q.Pause(id)
	until(t, "stopped", func() bool { q.mu.Lock(); defer q.mu.Unlock(); return len(q.live) == 0 })
	q.Remove(id)
	if files() != 0 {
		t.Error("a paused one left its file")
	}
}

func TestARecordFromBeforeACrashGoesOn(t *testing.T) {
	s, link, path, q := setup(t)
	s.hold.Store(true)
	id, _ := q.Add(link+"/a", "", "", "")
	until(t, "some bytes", func() bool { jobs, _ := q.List(); return jobs[0].Got == 1000 })
	q.Save()
	record, _ := os.ReadFile(path)
	q.Close()
	os.WriteFile(path, record, 0o600)
	s.hold.Store(false)
	_, set := q.List()
	again := open(t, path, set.Dir)
	defer again.Close()
	again.Start()
	until(t, "done", func() bool { return state(again, id) == Done })
	got, _ := os.ReadFile(filepath.Join(set.Dir, "a"))
	if !bytes.Equal(got, s.data) {
		t.Fatal("not the same file")
	}
	if st, _ := os.Stat(path); st.Mode().Perm() != 0o600 {
		t.Error(st.Mode())
	}
}

func TestNoNetworkWaitsAndGoesOnByItself(t *testing.T) {
	s, link, _, q := setup(t)
	told := make(chan Job, 9)
	q.Ended = func(j Job, _ map[string]string) { told <- j }
	s.status.Store(503)
	id, _ := q.Add(link+"/a", "", "", "")
	until(t, "waiting", func() bool { return state(q, id) == Waiting })
	if _, waiting := q.Busy(); !waiting {
		t.Error("the service would leave")
	}
	s.status.Store(0)
	until(t, "done", func() bool { q.Busy(); return state(q, id) == Done })
	if j := <-told; j.State != Done || len(told) != 0 {
		t.Error(j.State)
	}
	s.status.Store(404)
	id, _ = q.Add(link+"/b", "", "", "")
	until(t, "failed", func() bool { return state(q, id) == Failed })
	if j := <-told; j.Trouble != fetch.Gone {
		t.Error(j.Trouble)
	}
}

func TestADamagedRecordIsKeptAside(t *testing.T) {
	path := filepath.Join(t.TempDir(), "jobs.json")
	os.WriteFile(path, []byte("{nope"), 0o600)
	q := open(t, path, t.TempDir())
	defer q.Close()
	if raw, _ := os.ReadFile(path + ".damaged"); !strings.HasPrefix(string(raw), "{nope") {
		t.Error("lost")
	}
}

func TestSettingsAreMended(t *testing.T) {
	_, _, _, q := setup(t)
	q.Set(func(s *Settings) { *s = Settings{Dir: "x", Active: 99, Parts: -1, Limit: -5} })
	if _, s := q.List(); s.Active != 3 || s.Parts != 8 || s.Limit != 0 || !filepath.IsAbs(s.Dir) {
		t.Errorf("%+v", s)
	}
}

func TestAFolderThatCannotBeWrittenIsRefusedAndTheOldOneStays(t *testing.T) {
	locked := filepath.Join(t.TempDir(), "locked")
	if err := os.Mkdir(locked, 0o555); err != nil {
		t.Fatal(err)
	}
	if Usable(locked) && os.Getuid() != 0 {
		t.Fatal("a read-only folder was taken")
	}
	made := filepath.Join(t.TempDir(), "new", "folder")
	if !Usable(made) {
		t.Fatal("a folder that can be made was refused")
	}
	for _, dir := range []string{"", "relative", "/proc/x", "/dev/null"} {
		if Usable(dir) {
			t.Fatal(dir)
		}
	}
}

func TestATryAgainTellsTheWindowsWithoutLockingItself(t *testing.T) {
	s, link, _, q := setup(t)
	q.Changed = func() { q.List() }
	s.status.Store(503)
	id, _ := q.Add(link+"/a", "", "", "")
	until(t, "waiting", func() bool { return state(q, id) == Waiting })
	s.status.Store(0)
	time.Sleep(2 * q.Again)
	over := make(chan struct{})
	go func() { q.Busy(); close(over) }()
	select {
	case <-over:
	case <-time.After(2 * time.Second):
		t.Fatal("locked for good")
	}
	until(t, "done", func() bool { return state(q, id) == Done })
}

func TestARecordThatCannotBeWrittenIsToldAndWrittenLater(t *testing.T) {
	_, link, path, q := setup(t)
	dir := filepath.Dir(path)
	os.RemoveAll(dir)
	if err := os.WriteFile(dir, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	var told atomic.Int32
	q.Changed = func() { told.Add(1) }
	id, _ := q.Add(link+"/a", "", "", "")
	until(t, "done", func() bool { return state(q, id) == Done })
	until(t, "known", func() bool { return q.Unsaved() })
	q.wg.Wait()
	q.saves.Wait()
	before := told.Load()
	q.Save()
	if told.Load() != before {
		t.Error("told again although nothing changed")
	}
	os.Remove(dir)
	q.Save()
	if q.Unsaved() || told.Load() != before+1 {
		t.Error("the windows still think it is not written", told.Load(), before)
	}
	if raw, _ := os.ReadFile(path); !strings.Contains(string(raw), link) {
		t.Error("not written")
	}
}

func TestAFilePutInPlaceOfTheUnfinishedOneIsNeverRemoved(t *testing.T) {
	s, link, _, q := setup(t)
	_, set := q.List()
	for what, do := range map[string]func(int64) error{"remove": q.Remove, "restart": q.Restart} {
		s.hold.Store(true)
		id, _ := q.Add(link+"/"+what, "", "", "")
		temp := filepath.Join(set.Dir, what+".sellpart")
		until(t, "started", func() bool { _, err := os.Stat(temp); return err == nil })
		until(t, "written", func() bool {
			q.mu.Lock()
			defer q.mu.Unlock()
			r := q.live[id]
			return r != nil && r.task.File().Got() > 0
		})
		q.Pause(id)
		until(t, "stopped", func() bool { q.mu.Lock(); defer q.mu.Unlock(); return len(q.live) == 0 })
		os.Remove(temp)
		os.WriteFile(temp, []byte("somebody else's"), 0o600)
		s.hold.Store(false)
		if err := do(id); err != nil {
			t.Fatal(err)
		}
		time.Sleep(50 * time.Millisecond)
		if got, _ := os.ReadFile(temp); string(got) != "somebody else's" {
			t.Errorf("%s: %q", what, got)
		}
	}
}

func TestStartingAgainCountsTheTriesFromNought(t *testing.T) {
	s, link, _, q := setup(t)
	s.status.Store(503)
	id, _ := q.Add(link+"/a", "", "", "")
	tries := func() int { q.mu.Lock(); defer q.mu.Unlock(); return q.find(id).Tries }
	until(t, "some tries", func() bool { return state(q, id) == Waiting && tries() > 0 })
	q.Pause(id)
	until(t, "paused", func() bool { return state(q, id) == Paused })
	s.status.Store(0)
	s.hold.Store(true)
	if err := q.Restart(id); err != nil {
		t.Fatal(err)
	}
	if n := tries(); n != 0 {
		t.Fatalf("Restart kept %d tries: the next errors give up sooner", n)
	}
}
