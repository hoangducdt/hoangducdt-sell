package queue

import (
	"encoding/json"
	"net/http"
	"path/filepath"
	"sell-onedrive/internal/content"
	"strings"
	"testing"
	"time"

	"sell-onedrive/internal/store"
)

func TestRenameDuringFirstUploadKept(t *testing.T) {
	e := setup(t)
	e.sync(t)
	root := n(e.d.RootID)
	it := e.newFile(t, root, "video.mp4.part", "downloaded data")
	renamed := false
	e.r.OnProgress = func(cur *store.Item, kind string, done, total int64) {
		if kind == store.KindUpload && done == 0 && !renamed {
			renamed = true
			_ = e.st.Update(ctx, func(tx *store.Tx) error {
				x, _ := tx.ByInode(it.Inode)
				x.Name = "video.mp4"
				return tx.Put(x)
			})
		}
	}
	e.run(t)
	e.run(t)
	e.sync(t)
	got := e.byInode(t, it.Inode)
	_, cloudNew := e.d.Lookup("video.mp4")
	_, cloudOld := e.d.Lookup("video.mp4.part")
	if got.Name != "video.mp4" || !cloudNew || cloudOld {
		t.Fatalf("local %q, cloud new=%v old=%v", got.Name, cloudNew, cloudOld)
	}
}

func TestRenameDuringMkdirKept(t *testing.T) {
	e := setup(t)
	e.sync(t)
	root := n(e.d.RootID)
	dir := e.mkdir(t, root, "New folder")
	e.srv.Handle("POST /v1.0/drives/"+me+"/items/"+root+"/children", func(w http.ResponseWriter, r *http.Request) {
		id := e.d.AddFolder(e.d.RootID, "New folder")
		_ = e.st.Update(ctx, func(tx *store.Tx) error {
			x, _ := tx.Get(dir.DriveID, dir.ID)
			x.Name = "Photos"
			return tx.Put(x)
		})
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(201)
		_ = json.NewEncoder(w).Encode(map[string]any{"id": id, "name": "New folder", "folder": map[string]any{}, "eTag": "e", "cTag": "c"})
	})
	e.run(t)
	e.run(t)
	e.sync(t)
	got := e.byInode(t, dir.Inode)
	_, cloudNew := e.d.Lookup("Photos")
	if got.Name != "Photos" || !cloudNew {
		t.Fatalf("local %q, cloud Photos=%v", got.Name, cloudNew)
	}
}

func TestRmdirDuringMkdirDeletesCloudFolder(t *testing.T) {
	e := setup(t)
	e.sync(t)
	root := n(e.d.RootID)
	dir := e.mkdir(t, root, "tmpdir")
	e.srv.Handle("POST /v1.0/drives/"+me+"/items/"+root+"/children", func(w http.ResponseWriter, r *http.Request) {
		id := e.d.AddFolder(e.d.RootID, "tmpdir")
		_ = e.st.Update(ctx, func(tx *store.Tx) error { return tx.Delete(dir.DriveID, dir.ID) })
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(201)
		_ = json.NewEncoder(w).Encode(map[string]any{"id": id, "name": "tmpdir", "folder": map[string]any{}, "eTag": "e", "cTag": "c"})
	})
	e.run(t)
	if _, ok := e.d.Lookup("tmpdir"); ok {
		t.Fatal("removed here, still in the cloud")
	}
}

func TestRequeuedUploadOncePerRun(t *testing.T) {
	e := setup(t)
	e.sync(t)
	it := e.newFile(t, n(e.d.RootID), "log.txt", "line")
	sends := 0
	e.r.OnProgress = func(cur *store.Item, kind string, done, total int64) {
		if kind != store.KindUpload || done != 0 {
			return
		}
		sends++
		if sends > 5 {
			return
		}
		_ = e.st.Update(ctx, func(tx *store.Tx) error {
			x, _ := tx.ByInode(it.Inode)
			x.MTime = x.MTime.Add(time.Second)
			return tx.Put(x)
		})
	}
	e.run(t)
	if sends != 1 {
		t.Fatalf("sent %d times in one round", sends)
	}
	e.run(t)
	if sends != 2 {
		t.Fatalf("the next round sends it again: %d", sends)
	}
}

func TestRmdirDuringMkdirKeepsJoinedFolder(t *testing.T) {
	e := setup(t)
	e.sync(t)
	root := n(e.d.RootID)
	dir := e.mkdir(t, root, "Shared")
	e.d.AddFolder(e.d.RootID, "Shared")
	e.srv.Handle("GET /v1.0/drives/"+me+"/items/"+root+":/Shared:", func(w http.ResponseWriter, r *http.Request) {
		_ = e.st.Update(ctx, func(tx *store.Tx) error { return tx.Delete(dir.DriveID, dir.ID) })
		it, _ := e.d.Lookup("Shared")
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"id": it, "name": "Shared", "folder": map[string]any{}, "eTag": "e", "cTag": "c"})
	})
	e.run(t)
	if e.srv.Count("GET /v1.0/drives/"+me+"/items/"+root+":/Shared:") == 0 {
		t.Fatal("not the joined case")
	}
	if _, ok := e.d.Lookup("Shared"); !ok {
		t.Fatal("the cloud's own folder was deleted")
	}
}

func TestQueuedDownloadOfChangeHereSkipped(t *testing.T) {
	e := setup(t)
	id := e.d.AddFile(e.d.RootID, "p.txt", "cloud")
	e.sync(t)
	_ = e.st.Update(ctx, func(tx *store.Tx) error { return tx.Enqueue(me, n(id), store.KindDownload) })
	it := e.get(t, n(id))
	e.write(t, it, "my change")
	e.open[it.Inode] = true
	shown := 0
	e.r.OnProgress = func(cur *store.Item, kind string, done, total int64) {
		if kind == store.KindDownload {
			shown++
		}
	}
	e.run(t)
	if shown != 0 {
		t.Fatalf("%d download events for a file changed here", shown)
	}
}

func TestDownloadProgressInBytes(t *testing.T) {
	old := progressEvery
	progressEvery = 0
	t.Cleanup(func() { progressEvery = old })
	e := setup(t)
	id := e.d.AddFile(e.d.RootID, "big.bin", strings.Repeat("x", 5*4096+7))
	e.sync(t)
	_ = e.st.Update(ctx, func(tx *store.Tx) error { return tx.Enqueue(me, n(id), store.KindDownload) })
	var between []int64
	ended := false
	e.r.OnProgress = func(cur *store.Item, kind string, done, total int64) {
		if kind != store.KindDownload {
			return
		}
		if done >= total {
			ended = true
		} else if done > 0 {
			between = append(between, done)
		}
	}
	e.run(t)
	if !ended || len(between) == 0 {
		t.Fatalf("progress between 0 and the end: %v (ended %v)", between, ended)
	}
}

func TestDownloadBudgetEndsTheRound(t *testing.T) {
	e := setup(t)
	c, err := content.New(filepath.Join(t.TempDir(), "cache2"), e.st, e.r.G, content.Options{BlockSize: 4096, ReadAhead: -1, StallTimeout: 200 * time.Millisecond})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(c.Close)
	e.r.C = c
	id := e.d.AddFile(e.d.RootID, "slow.bin", strings.Repeat("y", 3*4096))
	e.sync(t)
	_ = e.st.Update(ctx, func(tx *store.Tx) error { return tx.Enqueue(me, n(id), store.KindDownload) })
	e.srv.StallDownloads(100)
	e.r.DownloadBudget = 150 * time.Millisecond
	began := time.Now()
	s := e.run(t)
	if took := time.Since(began); took > 5*time.Second {
		t.Fatalf("the round waited %v for a download past its budget", took)
	}
	if s.Failed != 0 || s.Deferred != 1 {
		t.Fatalf("stats %+v: want the download deferred, not failed", s)
	}
	var left []store.Transfer
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { left, err = tx.Transfers(store.KindDownload); return })
	if len(left) != 1 || left[0].Attempts != 0 {
		t.Fatalf("the download must stay queued, untried: %+v", left)
	}
	e.srv.StallDownloads(0)
	e.r.DownloadBudget = 0
	time.Sleep(400 * time.Millisecond)
	if s := e.run(t); s.Downloaded != 1 {
		t.Fatalf("next round: %+v", s)
	}
}
