package queue

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"sell-get/internal/fetch"
)

func TestEverythingStopsAndGoesOnTogether(t *testing.T) {
	s, link, _, q := setup(t)
	dir := t.TempDir()
	link += "/"
	s.hold.Store(true)
	var ids []int64
	for _, n := range []string{"a", "b", "c", "d", "e"} {
		id, err := q.Add(link+n, dir, n, "")
		if err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	until(t, "a running one", func() bool { return state(q, ids[0]) == Running })
	q.PauseAll()
	for _, id := range ids {
		until(t, "a pause", func() bool { return state(q, id) == Paused })
	}
	s.hold.Store(false)
	q.ResumeAll()
	for _, id := range ids {
		until(t, "an end", func() bool { return state(q, id) == Done })
	}
	q.PauseAll()
	if state(q, ids[0]) != Done {
		t.Error("a finished one was paused")
	}
}

func TestErasingTakesTheFileAndKeepsTheRowWhenItCannot(t *testing.T) {
	_, link, _, q := setup(t)
	dir := t.TempDir()
	link += "/"
	id, _ := q.Add(link+"film", dir, "film.mkv", "")
	until(t, "an end", func() bool { return state(q, id) == Done })
	if q.Erase(id) != ErrTrash || state(q, id) != Done {
		t.Fatal("the row went away with the file still there")
	}
	var gone []string
	q.Trash = func(paths []string) error { gone = paths; return nil }
	if err := q.Erase(id); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(gone, []string{filepath.Join(dir, "film.mkv")}) || state(q, id) != "" {
		t.Error(gone, state(q, id))
	}
}

func TestOnlyFilesOfTheDownloadAreErased(t *testing.T) {
	dir := t.TempDir()
	for _, n := range []string{"film.mkv", "film.vi.srt", "film.en.srt", "other"} {
		os.WriteFile(filepath.Join(dir, n), nil, 0o600)
	}
	f := fetch.File{Dir: dir, Name: "film.mkv", Media: &fetch.Media{Loose: true, Subs: []string{"vi", "../other"}}}
	if got := products(f); !slices.Equal(got, []string{filepath.Join(dir, "film.mkv"), filepath.Join(dir, "film.vi.srt")}) {
		t.Error(got)
	}
	for _, name := range []string{"", ".", "..", "../other", "a/b"} {
		if got := products(fetch.File{Dir: dir, Name: name}); got != nil {
			t.Error(name, got)
		}
	}
}

func TestLeavingWaitsForTheLastOneAndCanBeCalledOff(t *testing.T) {
	s, link, _, q := setup(t)
	dir := t.TempDir()
	link += "/"
	left := make(chan string, 4)
	q.Leave, q.Grace = func(how string) { left <- how }, 40*time.Millisecond
	if q.After("halt") != ErrAfter || q.After("off") != nil {
		t.Fatal("which ways are known")
	}
	q.Go()
	if _, n := q.Leaving(); n != 0 {
		t.Fatal("leaving before anything was downloaded")
	}
	id, _ := q.Add(link+"a", dir, "a", "")
	until(t, "an end", func() bool { return state(q, id) == Done })
	if _, n := q.Leaving(); n == 0 {
		t.Fatal("not leaving after the last one")
	}
	q.After("")
	time.Sleep(60 * time.Millisecond)
	if q.Go(); len(left) != 0 {
		t.Fatal("left although it was called off")
	}
	q.After("sleep")
	id, _ = q.Add(link+"b", dir, "b", "")
	until(t, "an end", func() bool { return state(q, id) == Done })
	s.hold.Store(true)
	last, _ := q.Add(link+"c", dir, "c", "")
	time.Sleep(60 * time.Millisecond)
	if q.Go(); len(left) != 0 {
		t.Fatal("left in the middle of a new download")
	}
	s.hold.Store(false)
	until(t, "an end", func() bool { return state(q, last) == Done })
	until(t, "the end", func() bool { q.Go(); return len(left) > 0 })
	if how, n := q.Leaving(); <-left != "sleep" || how != "" || n != 0 {
		t.Error(how, n)
	}
}

func TestTypedHeadersStayWithTheirSite(t *testing.T) {
	seen := make(chan http.Header, 8)
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { seen <- r.Header; w.Write([]byte("x")) }))
	defer other.Close()
	home := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen <- r.Header
		http.Redirect(w, r, other.URL+"/file", http.StatusFound)
	}))
	defer home.Close()
	_, _, _, q := setup(t)
	dir := t.TempDir()
	id, err := q.AddFrom(home.URL+"/file", dir, "named.bin", "", fetch.Visit{More: "X-Key: secret\nauthorization: Bearer t"})
	if err != nil {
		t.Fatal(err)
	}
	until(t, "an end", func() bool { return state(q, id) == Done })
	first, second := <-seen, <-seen
	if first.Get("X-Key") != "secret" || first.Get("Authorization") != "Bearer t" {
		t.Error("the site did not get them", first)
	}
	if second.Get("X-Key") != "" || second.Get("Authorization") != "" {
		t.Error("another site got them", second)
	}
	if _, err := os.Stat(filepath.Join(dir, "named.bin")); err != nil {
		t.Error(err)
	}
	for _, bad := range []string{"Host: x", "Range: bytes=0-1", "no colon", ": x", "A b: c", "X: a\rb", "\n"} {
		if _, err := q.AddFrom("https://a.example/x", dir, "", "", fetch.Visit{More: bad}); err != ErrVisit {
			t.Errorf("%q: %v", bad, err)
		}
	}
}
