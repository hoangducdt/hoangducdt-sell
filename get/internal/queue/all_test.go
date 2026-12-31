package queue

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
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
	for _, n := range []string{"film.mkv", "film.vi.srt", "film (1).vi.srt", "film.en.srt", "other"} {
		os.WriteFile(filepath.Join(dir, n), []byte(n), 0o600)
	}
	f := fetch.File{Dir: dir, Name: "film.mkv", Media: &fetch.Media{Loose: true, Subs: []string{"vi", "en"}}}
	f.Made = []fetch.Made{fetch.Mark(dir, "film.mkv"), fetch.Mark(dir, "film (1).vi.srt")}
	if got, kept := products(f); kept || !slices.Equal(got, []string{filepath.Join(dir, "film.mkv"), filepath.Join(dir, "film (1).vi.srt")}) {
		t.Error(got, kept)
	}
	for _, name := range []string{"", ".", "..", "../other", "a/b"} {
		g := fetch.File{Dir: dir, Name: name, Made: []fetch.Made{{Name: name}}}
		if got, _ := products(g); got != nil {
			t.Error(name, got)
		}
	}
	if got, kept := products(fetch.File{Dir: dir, Name: "film.mkv"}); got != nil || !kept {
		t.Error("a row saved before files were marked took a file:", got)
	}
}

func TestAFileChangedAfterTheDownloadIsKept(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "film.mkv")
	os.WriteFile(path, []byte("downloaded"), 0o600)
	f := fetch.File{Dir: dir, Name: "film.mkv", Made: []fetch.Made{fetch.Mark(dir, "film.mkv")}}
	os.WriteFile(path, []byte("edited by the user"), 0o600)
	if got, kept := products(f); got != nil || !kept {
		t.Error("an edited file was taken:", got, kept)
	}
	os.Remove(path)
	os.WriteFile(path, []byte("downloaded"), 0o600)
	later := time.Now().Add(time.Hour)
	os.Chtimes(path, later, later)
	if got, kept := products(f); got != nil || !kept {
		t.Error("a file put in its place was taken:", got, kept)
	}
	os.Remove(path)
	os.Symlink(filepath.Join(dir, "elsewhere"), path)
	if got, _ := products(f); got != nil {
		t.Error("a link was taken:", got)
	}
}

func TestAMagnetWithoutItsFileListTakesNothing(t *testing.T) {
	dir := t.TempDir()
	os.Mkdir(filepath.Join(dir, "Phim"), 0o700)
	os.WriteFile(filepath.Join(dir, "Phim", "mine.txt"), nil, 0o600)
	f := fetch.File{Dir: dir, Name: "Phim", Torrent: &fetch.Torrent{}}
	if got, _ := products(f); got != nil {
		t.Error("a folder of the user was taken by a magnet with no metadata:", got)
	}
}

func TestATorrentFolderWithFilesOfTheUserLosesOnlyItsOwnFiles(t *testing.T) {
	dir := t.TempDir()
	root := filepath.Join(dir, "Album")
	os.MkdirAll(filepath.Join(root, "cd1"), 0o700)
	for _, n := range []string{"cd1/a.flac", "b.flac", "cover.jpg"} {
		os.WriteFile(filepath.Join(root, n), nil, 0o600)
	}
	files := []fetch.TorrentFile{{Path: "Album/cd1/a.flac"}, {Path: "Album/b.flac"}, {Path: "Album/pad", Pad: true}}
	f := fetch.File{Dir: dir, Name: "Album", Torrent: &fetch.Torrent{Files: files, Want: []bool{true, true, false}}}
	f.Made = []fetch.Made{fetch.Mark(dir, "Album/cd1/a.flac"), fetch.Mark(dir, "Album/b.flac")}
	if got, kept := products(f); kept || !slices.Equal(got, []string{filepath.Join(root, "b.flac"), filepath.Join(root, "cd1", "a.flac")}) {
		t.Error(got, kept)
	}
	os.Remove(filepath.Join(root, "cover.jpg"))
	if got, kept := products(f); kept || !slices.Equal(got, []string{root}) {
		t.Error(got, kept)
	}
	os.RemoveAll(root)
	os.Symlink(dir, root)
	if got, _ := products(f); got != nil {
		t.Error("a linked folder was taken:", got)
	}
}

func TestATorrentFileTheUserReplacedIsKept(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "one.iso")
	os.WriteFile(path, []byte("downloaded"), 0o600)
	f := fetch.File{Dir: dir, Name: "one.iso", Torrent: &fetch.Torrent{Files: []fetch.TorrentFile{{Path: "one.iso"}}, Want: []bool{true}}}
	if got, kept := products(f); got != nil || !kept {
		t.Error("a file never marked was taken:", got, kept)
	}
	f.Made = []fetch.Made{fetch.Mark(dir, "one.iso")}
	if got, kept := products(f); kept || !slices.Equal(got, []string{path}) {
		t.Error(got, kept)
	}
	os.WriteFile(path+".new", []byte("personal"), 0o600)
	os.Rename(path+".new", path)
	if got, kept := products(f); got != nil || !kept {
		t.Error("the file of the user was taken:", got, kept)
	}
}

func TestAFileNamedLikeASkippedOneOfTheTorrentIsLeftAlone(t *testing.T) {
	dir := t.TempDir()
	os.Mkdir(filepath.Join(dir, "Album"), 0o700)
	for _, n := range []string{"a.flac", "notes.txt"} {
		os.WriteFile(filepath.Join(dir, "Album", n), []byte(n), 0o600)
	}
	f := fetch.File{Dir: dir, Name: "Album", Made: []fetch.Made{fetch.Mark(dir, "Album/a.flac")},
		Torrent: &fetch.Torrent{Files: []fetch.TorrentFile{{Path: "Album/a.flac"}, {Path: "Album/notes.txt"}}, Want: []bool{true, false}}}
	if got, kept := products(f); kept || !slices.Equal(got, []string{filepath.Join(dir, "Album", "a.flac")}) {
		t.Error(got, kept)
	}
	f.Torrent.Files[1].Path = "../notes.txt"
	if got, _ := products(f); got != nil {
		t.Error("a path outside the folder was followed:", got)
	}
}

func TestAFinishedRowStaysInTheListUntilTheTrashAnswers(t *testing.T) {
	_, link, _, q := setup(t)
	id, _ := q.Add(link+"/film", t.TempDir(), "film.mkv", "")
	until(t, "an end", func() bool { return state(q, id) == Done })
	asked, answer := make(chan bool), make(chan error)
	q.Trash = func([]string) error { asked <- true; return <-answer }
	over := make(chan error)
	go func() { over <- q.Erase(id) }()
	<-asked
	q.Clear()
	q.mu.Lock()
	for i := range keepEnded + 1 {
		q.jobs = append(q.jobs, &Job{ID: int64(5000 + i), State: Done})
	}
	q.trim()
	q.mu.Unlock()
	if state(q, id) != Done {
		t.Error("the row went before its file")
	}
	answer <- ErrTrash
	if <-over != ErrTrash || state(q, id) != Done {
		t.Error("the row was lost with the file still there")
	}
}

type seeding struct{ f fetch.File }

func (s seeding) Run(ctx context.Context) error { <-ctx.Done(); return ctx.Err() }
func (s seeding) File() fetch.File              { return s.f }
func (s seeding) Durable() fetch.File           { return s.f }

func TestErasingARunningTorrentKeepsTheRowWhenItsFilesStay(t *testing.T) {
	_, _, _, q := setup(t)
	dir := t.TempDir()
	path := filepath.Join(dir, "one.iso")
	os.WriteFile(path, []byte("downloaded"), 0o600)
	f := fetch.File{Dir: dir, Name: "one.iso", Made: []fetch.Made{fetch.Mark(dir, "one.iso")},
		Torrent: &fetch.Torrent{Files: []fetch.TorrentFile{{Path: "one.iso"}}, Want: []bool{true}, Finished: true}}
	start := func(id int64) {
		ctx, stop := context.WithCancel(context.Background())
		q.mu.Lock()
		q.jobs = append(q.jobs, &Job{ID: id, State: Running, File: f})
		q.live[id] = &running{task: seeding{f: f}, stop: stop}
		q.wg.Add(1)
		q.mu.Unlock()
		go q.run(ctx, id, seeding{f: f})
	}
	trouble := func(id int64) string {
		q.mu.Lock()
		defer q.mu.Unlock()
		if j := q.find(id); j != nil && j.State == Failed {
			return j.Trouble
		}
		return ""
	}
	start(901)
	if err := q.Erase(901); err != nil {
		t.Fatal(err)
	}
	until(t, "the row comes back", func() bool { return trouble(901) == "trash" })
	taken := make(chan []string, 1)
	asked, gone := make(chan bool, 1), make(chan bool)
	q.Trash = func(paths []string) error { asked <- true; <-gone; taken <- paths; return nil }
	start(902)
	_ = q.Erase(902)
	select {
	case <-asked:
	case <-time.After(10 * time.Second):
		t.Fatal("nothing was put in the trash")
	}
	q.ResumeAll()
	if q.Resume(902) != ErrNone || q.Erase(902) != nil || state(q, 902) != Paused {
		t.Error("the row could be used while its files were leaving", state(q, 902))
	}
	q.Save()
	if raw, _ := os.ReadFile(q.path); !strings.Contains(string(raw), `"id":902`) && !strings.Contains(string(raw), `"id": 902`) {
		t.Error("the row was not kept on disk while its files were leaving")
	}
	close(gone)
	until(t, "the row goes", func() bool { return state(q, 902) == "" })
	if got := <-taken; !slices.Equal(got, []string{path}) {
		t.Error(got)
	}
	os.WriteFile(path, []byte("personal"), 0o600)
	start(903)
	_ = q.Erase(903)
	until(t, "the row says why", func() bool { return trouble(903) == "kept" })
	if len(taken) != 0 {
		t.Error("the file of the user was taken")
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
