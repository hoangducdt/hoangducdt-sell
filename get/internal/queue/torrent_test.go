package queue

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"sync/atomic"
	"testing"
	"time"

	"sell-get/internal/fetch"
)

func TestTorrentSourcesAreCheckedAndAddedOnce(t *testing.T) {
	_, _, _, q := setup(t)
	q.Set(func(s *Settings) { s.Torrent.NoWeb = true })
	file := filepath.Join(t.TempDir(), "Phim hay.torrent")
	if err := os.WriteFile(file, []byte("d4:infod4:name1:xee"), 0o600); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"magnet:?dn=x", "relative.torrent", filepath.Join(t.TempDir(), "none.torrent"), "https://a/b.iso", "ftp://a/b.torrent"} {
		if _, err := q.AddTorrent(bad, "", false); !errors.Is(err, ErrLink) {
			t.Errorf("%q gave %v", bad, err)
		}
	}
	magnet := "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=B%E1%BA%A3n%20%2F%2E%2E%2Fhay"
	id, err := q.AddTorrent(magnet, "", true)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := q.AddTorrent(magnet, "", false); !errors.Is(err, ErrTwice) {
		t.Fatalf("twice: %v", err)
	}
	web, err := q.AddTorrent("https://a.example/t%E1%BA%ADp/Phim%20m%E1%BB%9Bi.torrent?k=1", "", false)
	if err != nil {
		t.Fatal(err)
	}
	other, err := q.AddTorrent(file, "", false)
	if err != nil {
		t.Fatal(err)
	}
	jobs, _ := q.List()
	names := map[int64]string{}
	for _, j := range jobs {
		names[j.ID] = j.Name
		if !j.Torrent {
			t.Fatalf("%d not marked as a torrent", j.ID)
		}
	}
	if names[id] != "hay" || names[other] != "Phim hay" || names[web] != "Phim mới" {
		t.Fatalf("names %v", names)
	}
	files, err := q.Files(id)
	if err != nil || !files.Pick {
		t.Fatalf("pick not kept: %+v %v", files, err)
	}
}

func writeJobs(t *testing.T, path string, jobs []Job) {
	t.Helper()
	raw, err := json.Marshal(saved{Next: 10, Jobs: jobs, Settings: Settings{Active: 0}})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, raw, 0o600); err != nil {
		t.Fatal(err)
	}
}

func torrentJob(id int64, state, dir string) Job {
	return Job{ID: id, State: state, File: fetch.File{URL: "magnet:?xt=urn:btih:" + string(rune('a'+id)) + "0", Dir: dir, Name: "x", Size: 9,
		Torrent: &fetch.Torrent{Key: id, Pick: true, Files: []fetch.TorrentFile{{Path: "x/a", Size: 4}, {Path: "x/b", Size: 5}}}}}
}

func TestChoosingFilesOfAWaitingTorrentIsKeptAndSized(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(t.TempDir(), "get", "jobs.json")
	writeJobs(t, path, []Job{torrentJob(3, Paused, dir)})
	q := open(t, path, dir)
	defer q.Close()
	if err := q.Want(3, []bool{true}); err == nil {
		t.Fatal("a choice of the wrong length was taken")
	}
	if err := q.Want(3, []bool{false, true}); err != nil {
		t.Fatal(err)
	}
	files, _ := q.Files(3)
	if files.Pick || len(files.Want) != 2 || files.Want[0] || !files.Want[1] {
		t.Fatalf("%+v", files)
	}
	jobs, _ := q.List()
	if jobs[0].Size != 5 {
		t.Fatalf("size %d", jobs[0].Size)
	}
	if err := q.Want(3, []bool{false, false}); err == nil {
		t.Fatal("choosing nothing was taken")
	}
}

func TestRemovedAndClearedTorrentsLeaveNoResumeData(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(t.TempDir(), "get", "jobs.json")
	writeJobs(t, path, []Job{torrentJob(3, Paused, dir), torrentJob(4, Done, dir)})
	resume := filepath.Join(filepath.Dir(path), "torrent")
	if err := os.MkdirAll(resume, 0o700); err != nil {
		t.Fatal(err)
	}
	for _, n := range []string{"3.resume", "4.resume"} {
		if err := os.WriteFile(filepath.Join(resume, n), []byte("d"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	q := open(t, path, dir)
	defer q.Close()
	if err := q.Remove(3); err != nil {
		t.Fatal(err)
	}
	q.Clear()
	for _, n := range []string{"3.resume", "4.resume"} {
		if _, err := os.Stat(filepath.Join(resume, n)); !errors.Is(err, os.ErrNotExist) {
			t.Fatalf("%s left behind", n)
		}
	}
}

func TestWebTrackerListsAreFetchedOnlyOnceATorrentRuns(t *testing.T) {
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		w.Write([]byte("udp://from-web:1/announce\n"))
	}))
	defer srv.Close()
	_, link, _, q := setup(t)
	q.Set(func(s *Settings) {
		s.Torrent.WebSources = []string{srv.URL + "/list"}
		s.Torrent.Trackers = []string{"udp://own:2"}
	})
	if _, err := q.Add(link, "", "", ""); err != nil {
		t.Fatal(err)
	}
	time.Sleep(50 * time.Millisecond)
	if hits.Load() != 0 {
		t.Fatal("tracker lists fetched without a torrent")
	}
	if _, err := q.AddTorrent("magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567", "", true); err != nil {
		t.Fatal(err)
	}
	until(t, "the web list", func() bool {
		q.mu.Lock()
		defer q.mu.Unlock()
		return slices.Equal(q.trackers, []string{"udp://from-web:1/announce", "udp://own:2"})
	})
	if hits.Load() != 1 {
		t.Fatalf("fetched %d times", hits.Load())
	}
}
