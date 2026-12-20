package daemon

import (
	"fmt"
	"path/filepath"
	"testing"
	"time"

	"sell-onedrive/internal/store"
)

// audit 6.159.10 P5-3: the status read the whole queue, one row at a time, and every cache entry with its
// block bitmap: 100 ms and more at tens of thousands of entries — and the shell asks for it often, pinning
// a big folder twice a file. It counts in the database now and keeps the cache total for a while.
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
	s, err := d.Status(ctx) // (the first one counts the cache)
	if err != nil {
		t.Fatal(err)
	}
	if q := s["queue"].(map[string]int); q[store.KindDownload] != n {
		t.Fatalf("%v", q)
	}
	if c := s["cache"].(map[string]any); c["blocks"] != int64(n*256) {
		t.Fatalf("%v", c)
	}
	// Against reading the same queue row by row, here and now, not a time: the runner's speed is not what is
	// tested (a slow one took 815 ms for the 800 allowed with -race). The fastest of a few of each.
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
	if status >= rows { // (0.3-0.5 of it; with the rows or the cache entries read again: 1.4-1.8)
		t.Fatalf("a status takes %v, reading the whole queue %v", status, rows)
	}
}
