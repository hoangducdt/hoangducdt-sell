package daemon

import (
	"fmt"
	"path/filepath"
	"testing"
	"time"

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

// audit 6.159.10 P5-6: activity listed up to 500 waiting operations, each looked up and its path built in
// a transaction of its own — ~170-300 ms every 2 s while Settings showed OneDrive (500 waiting). The list
// asks for what it shows now (10 unless "Show all"), all in one read.
func TestActivityCost(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	_ = st.Update(ctx, func(tx *store.Tx) error {
		_ = tx.Put(&store.Item{DriveID: "d", ID: "root", Name: "root", Dir: true, Scope: "me", Inode: store.RootInode})
		parent := "root"
		for i := 0; i < 5; i++ { // (paths a few folders deep, as a real drive)
			id := fmt.Sprintf("f%d", i)
			_ = tx.Put(&store.Item{DriveID: "d", ID: id, ParentDrive: "d", ParentID: parent, Name: id, Dir: true, Scope: "me"})
			parent = id
		}
		for i := 0; i < 500; i++ {
			id := fmt.Sprintf("i%d", i)
			_ = tx.Put(&store.Item{DriveID: "d", ID: id, ParentDrive: "d", ParentID: parent, Name: id + ".txt", Scope: "me", Size: 1})
			if err := tx.Enqueue("d", id, store.KindUpload); err != nil {
				return err
			}
		}
		return nil
	})
	d := &Daemon{S: st, Mount: "/mnt/od", state: StateOK, transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1)}
	start := time.Now()
	res, err := d.handle(ctx, ipc.Request{Cmd: "activity"})
	took := time.Since(start)
	if err != nil {
		t.Fatal(err)
	}
	m := res.(map[string]any)
	pending := m["pending"].([]map[string]any)
	if len(pending) != 10 || m["waiting"] != 500 || pending[0]["path"] != "/mnt/od/f0/f1/f2/f3/f4/i0.txt" {
		t.Fatalf("%d %v %v", len(pending), m["waiting"], pending[0])
	}
	t.Logf("activity, 500 waiting: %v", took)
	bound := 50 * time.Millisecond // (all 500 looked up one transaction each: ~170-300 ms)
	if raceOn {                    // (the database is Go too: -race slows each query ~50×)
		bound *= 20
	}
	if took > bound {
		t.Fatalf("activity took %v", took)
	}
	res, _ = d.handle(ctx, ipc.Request{Cmd: "activity", Max: 500}) // ("Show all")
	if all := res.(map[string]any)["pending"].([]map[string]any); len(all) != 500 || all[499]["path"] != "/mnt/od/f0/f1/f2/f3/f4/i499.txt" {
		t.Fatalf("all: %d", len(all))
	}
}
