package daemon

import (
	"path/filepath"
	"testing"

	"sell-onedrive/internal/ipc"
	"sell-onedrive/internal/store"
)

// The whole list, as OneDrive's own activity: what waits (in queue order, by path), what moves now and
// what finished lately (newest first, at most recentMax).
func TestActivity(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	var a, b *store.Item
	_ = st.Update(ctx, func(tx *store.Tx) error {
		_ = tx.Put(&store.Item{DriveID: "d", ID: "root", Name: "root", Dir: true, Scope: "me", Inode: store.RootInode})
		a = &store.Item{DriveID: "d", ID: "a", ParentDrive: "d", ParentID: "root", Name: "a.txt", Scope: "me", Size: 4}
		b = &store.Item{DriveID: "d", ID: "b", ParentDrive: "d", ParentID: "root", Name: "b.bin", Scope: "me", Size: 10}
		_ = tx.Put(a)
		_ = tx.Put(b)
		_ = tx.Enqueue("d", "a", store.KindUpload)
		return tx.Enqueue("d", "b", store.KindUpload)
	})
	d := &Daemon{S: st, Mount: "/mnt/od", state: StateOK, transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1)}
	d.progress(b, "upload", 3, 10)
	d.progress(a, "upload", 0, 4)
	d.progress(a, "upload", 4, 4)
	res, err := d.handle(ctx, ipc.Request{Cmd: "activity"})
	if err != nil {
		t.Fatal(err)
	}
	m := res.(map[string]any)
	pending := m["pending"].([]map[string]any)
	if len(pending) != 2 || pending[0]["path"] != "/mnt/od/a.txt" || pending[1]["path"] != "/mnt/od/b.bin" || pending[1]["kind"] != "upload" {
		t.Fatalf("pending %+v", pending)
	}
	if m["waiting"] != 2 {
		t.Fatalf("%+v", m)
	}
	recent := m["recent"].([]map[string]any)
	if len(recent) != 1 || recent[0]["path"] != "/mnt/od/a.txt" || recent[0]["size"] != int64(4) || recent[0]["at"] == "" {
		t.Fatalf("recent %+v", recent)
	}
	for i := 0; i < recentMax+20; i++ {
		d.progress(a, "download", 4, 4)
	}
	res, _ = d.handle(ctx, ipc.Request{Cmd: "activity"})
	if r := res.(map[string]any)["recent"].([]map[string]any); len(r) != recentMax || r[0]["kind"] != "download" {
		t.Fatalf("capped, newest first: %d %+v", len(r), r[0])
	}
}
