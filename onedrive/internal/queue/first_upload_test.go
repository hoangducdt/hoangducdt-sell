package queue

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"sell-onedrive/internal/store"
)

// audit 6.159.10 F-03: a new file renamed while its first upload ran (a browser's x.mp4.part → x.mp4)
// kept the old name in the cloud, and the next sync brought the old name back here
func TestRenameDuringFirstUploadKept(t *testing.T) {
	e := setup(t)
	e.sync(t)
	root := n(e.d.RootID)
	it := e.newFile(t, root, "video.mp4.part", "downloaded data")
	renamed := false
	e.r.OnProgress = func(cur *store.Item, kind string, done, total int64) {
		if kind == store.KindUpload && done == 0 && !renamed { // what fusefs Rename does for a local item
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

// the same for a new folder renamed while it was being made
func TestRenameDuringMkdirKept(t *testing.T) {
	e := setup(t)
	e.sync(t)
	root := n(e.d.RootID)
	dir := e.mkdir(t, root, "New folder")
	e.srv.Handle("POST /v1.0/drives/"+me+"/items/"+root+"/children", func(w http.ResponseWriter, r *http.Request) {
		id := e.d.AddFolder(e.d.RootID, "New folder")
		_ = e.st.Update(ctx, func(tx *store.Tx) error { // renamed meanwhile (fusefs Rename of a local item)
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

// audit 6.159.10 F-12: a folder removed here while it was being made stayed in the cloud, and came back
// with the next sync
func TestRmdirDuringMkdirDeletesCloudFolder(t *testing.T) {
	e := setup(t)
	e.sync(t)
	root := n(e.d.RootID)
	dir := e.mkdir(t, root, "tmpdir")
	e.srv.Handle("POST /v1.0/drives/"+me+"/items/"+root+"/children", func(w http.ResponseWriter, r *http.Request) {
		id := e.d.AddFolder(e.d.RootID, "tmpdir")
		_ = e.st.Update(ctx, func(tx *store.Tx) error { return tx.Delete(dir.DriveID, dir.ID) }) // rmdir meanwhile
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(201)
		_ = json.NewEncoder(w).Encode(map[string]any{"id": id, "name": "tmpdir", "folder": map[string]any{}, "eTag": "e", "cTag": "c"})
	})
	e.run(t)
	if _, ok := e.d.Lookup("tmpdir"); ok {
		t.Fatal("removed here, still in the cloud")
	}
}

// audit 6.159.10 F-11: an upload that ends with the file changed again stays queued — and was sent again
// in the same round, with no bound while the file kept changing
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
		if sends > 5 { // (bounded here: before the fix, no end while the file kept changing)
			return
		}
		_ = e.st.Update(ctx, func(tx *store.Tx) error { // written again while it is sent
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

// …but a folder that was in the cloud already (the new one joined it) is never deleted that way
func TestRmdirDuringMkdirKeepsJoinedFolder(t *testing.T) {
	e := setup(t)
	e.sync(t)
	root := n(e.d.RootID)
	dir := e.mkdir(t, root, "Shared")
	e.d.AddFolder(e.d.RootID, "Shared") // made on another PC meanwhile: 409, then joined
	e.srv.Handle("GET /v1.0/drives/"+me+"/items/"+root+":/Shared:", func(w http.ResponseWriter, r *http.Request) {
		_ = e.st.Update(ctx, func(tx *store.Tx) error { return tx.Delete(dir.DriveID, dir.ID) }) // rmdir meanwhile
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

// audit 6.159.10 F-18: a pinned file's download queued, then the file changed here: nothing is fetched and
// nothing shows as downloading (the tray would list it)
func TestQueuedDownloadOfChangeHereSkipped(t *testing.T) {
	e := setup(t)
	id := e.d.AddFile(e.d.RootID, "p.txt", "cloud")
	e.sync(t)
	_ = e.st.Update(ctx, func(tx *store.Tx) error { return tx.Enqueue(me, n(id), store.KindDownload) })
	it := e.get(t, n(id))
	e.write(t, it, "my change")
	e.open[it.Inode] = true // (still open for writing: its upload waits, the change stays here)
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
