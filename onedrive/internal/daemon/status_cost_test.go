package daemon

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"sell-onedrive/internal/store"
)

func TestStatusCostBounded(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	const n = 40000
	full := make([]byte, 32)
	for i := range full {
		full[i] = 0xff
	}
	_ = st.Update(ctx, func(tx *store.Tx) error {
		for i := 0; i < n; i++ {
			id := fmt.Sprintf("d!%d", i)
			if err := tx.Enqueue("d", id, store.KindDownload); err != nil {
				return err
			}
			if err := tx.PutCache(&store.CacheFile{DriveID: "d", ID: id, CTag: "c", Size: 1 << 20, Blocks: full}); err != nil {
				return err
			}
		}
		return nil
	})
	d := &Daemon{S: st, Mount: "/mnt/od", state: StateOK, transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1)}
	s, err := d.Status(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if q := s["queue"].(map[string]int); q[store.KindDownload] != n {
		t.Fatalf("%v", q)
	}
	if c := s["cache"].(map[string]any); c["blocks"] != int64(n*256) {
		t.Fatalf("%v", c)
	}
	fastest := func(f func() error) time.Duration {
		best := time.Duration(1<<63 - 1)
		for i := 0; i < 5; i++ {
			start := time.Now()
			if err := f(); err != nil {
				t.Fatal(err)
			}
			best = min(best, time.Since(start))
		}
		return best
	}
	status := fastest(func() error { _, err := d.Status(ctx); return err })
	rows := fastest(func() error {
		return st.View(ctx, func(tx *store.Tx) error { _, err := tx.Queue(); return err })
	})
	t.Logf("status %v, the queue row by row %v", status, rows)
	if status >= rows {
		t.Fatalf("a status takes %v, reading the whole queue %v", status, rows)
	}
}

func TestStatusCacheTotalNotRecountedAtPollCadence(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	put := func(id string) {
		if err := st.Update(ctx, func(tx *store.Tx) error {
			return tx.PutCache(&store.CacheFile{DriveID: "d", ID: id, CTag: "c", Size: 4096, Blocks: []byte{1}})
		}); err != nil {
			t.Fatal(err)
		}
	}
	put("d!1")
	at := time.Unix(1e9, 0)
	old := clock
	t.Cleanup(func() { clock = old })
	clock = func() time.Time { return at }
	d := &Daemon{S: st, Mount: "/mnt/od", state: StateOK, transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1)}
	blocks := func() any {
		s, err := d.Status(ctx)
		if err != nil {
			t.Fatal(err)
		}
		return s["cache"].(map[string]any)["blocks"]
	}
	if b := blocks(); b != int64(1) {
		t.Fatal(b)
	}
	put("d!2")
	for i := 0; i < 3; i++ {
		at = at.Add(15 * time.Second)
		if b := blocks(); b != int64(1) {
			t.Fatalf("poll %d: counted again (%v)", i, b)
		}
	}
	d.cacheChanged()
	if b := blocks(); b != int64(2) {
		t.Fatalf("after the cache changed: %v", b)
	}
}

func bytesRead(t *testing.T) int64 {
	raw, err := os.ReadFile("/proc/self/io")
	if err != nil {
		t.Skip(err)
	}
	var n int64
	if _, err := fmt.Sscanf(string(raw), "rchar: %d", &n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestStatusCacheTotalReadsOnlyTheCacheTable(t *testing.T) {
	path := filepath.Join(t.TempDir(), "db")
	st, err := store.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	const n = 20000
	if err := st.Update(ctx, func(tx *store.Tx) error {
		for i := 0; i < n; i++ {
			id := fmt.Sprintf("d!%08d", (i*7919)%n)
			if err := tx.Put(&store.Item{DriveID: "d", ID: id, Name: strings.Repeat("n", 200) + id}); err != nil {
				return err
			}
			if err := tx.PutCache(&store.CacheFile{DriveID: "d", ID: id, CTag: "c", Size: 4096, Blocks: []byte{1}}); err != nil {
				return err
			}
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	st.Close()
	if st, err = store.Open(path); err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	d := &Daemon{S: st, Mount: "/mnt/od", state: StateOK, transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1)}
	before := bytesRead(t)
	s, err := d.Status(ctx)
	if err != nil {
		t.Fatal(err)
	}
	read := bytesRead(t) - before
	if c := s["cache"].(map[string]any); c["blocks"] != int64(n) {
		t.Fatalf("%v", c)
	}
	if read > info.Size()/2 {
		t.Fatalf("a status read %d bytes, the database is %d", read, info.Size())
	}
}

func TestStatusCacheTotalKeptWhileTheCacheStays(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	update := func(fn func(tx *store.Tx) error) {
		if err := st.Update(ctx, fn); err != nil {
			t.Fatal(err)
		}
	}
	put := func(id string) {
		update(func(tx *store.Tx) error {
			return tx.PutCache(&store.CacheFile{DriveID: "d", ID: id, CTag: "c", Size: 4096, Blocks: []byte{1}})
		})
	}
	put("d!1")
	at := time.Unix(1e9, 0)
	old := clock
	t.Cleanup(func() { clock = old })
	clock = func() time.Time { return at }
	d := &Daemon{S: st, Mount: "/mnt/od", state: StateOK, transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1)}
	blocks := func() any {
		s, err := d.Status(ctx)
		if err != nil {
			t.Fatal(err)
		}
		return s["cache"].(map[string]any)["blocks"]
	}
	blocks()
	d.cached = 99
	at = at.Add(time.Hour)
	update(func(tx *store.Tx) error { return tx.PutScope(&store.Scope{Key: "me"}) })
	if b := blocks(); b != int64(99) {
		t.Fatalf("counted again with nothing cached or dropped: %v", b)
	}
	put("d!2")
	if b := blocks(); b != int64(2) {
		t.Fatalf("after a file was cached: %v", b)
	}
	at = at.Add(time.Hour)
	update(func(tx *store.Tx) error { return tx.DeleteCache("d", "d!1") })
	if b := blocks(); b != int64(1) {
		t.Fatalf("after a file was dropped: %v", b)
	}
	at = at.Add(time.Hour)
	update(func(tx *store.Tx) error { return tx.DropCaches() })
	if b := blocks(); b != int64(0) {
		t.Fatalf("after every file was dropped: %v", b)
	}
}
