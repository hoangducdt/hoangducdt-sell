package content

import (
	"strings"
	"testing"
	"time"

	"sell-onedrive/internal/delta"
	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/store"
)

func TestGCSkippedWhileNothingCanBeOverTheLimit(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 4*bs)
	id := graph.NormalizeItemID(e.d.AddFile(e.d.RootID, "a.bin", strings.Repeat("x", 4*bs)))
	if _, err := (&delta.Syncer{G: e.g, S: e.st}).Sync(ctx); err != nil {
		t.Fatal(err)
	}
	const roomy, tight = 1000 * bs, 6 * bs
	now := time.Now()
	if !e.c.GCDue(roomy, time.Hour, now) {
		t.Fatal("the first round must look")
	}
	if _, err := e.c.GC(ctx, roomy, time.Hour, nil); err != nil {
		t.Fatal(err)
	}
	now = time.Now()
	for _, c := range []struct {
		name  string
		limit int64
		keep  time.Duration
		at    time.Time
		want  bool
	}{
		{"idle", roomy, time.Hour, now.Add(time.Minute), false},
		{"another limit", tight, time.Hour, now.Add(time.Minute), true},
		{"another keep", roomy, time.Minute, now.Add(time.Minute), true},
		{"long ago", roomy, time.Hour, now.Add(sweepEvery + time.Second), true},
		{"the clock went back", roomy, time.Hour, now.Add(-time.Hour), true},
	} {
		if got := e.c.GCDue(c.limit, c.keep, c.at); got != c.want {
			t.Errorf("%s: due %v, want %v", c.name, got, c.want)
		}
	}
	if _, err := e.c.GC(ctx, 2*bs, time.Hour, nil); err != nil {
		t.Fatal(err)
	}
	var it *store.Item
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { it, err = tx.Get("0a1b2c3d4e5f6071", id); return })
	if _, err := e.c.ReadAt(ctx, it, make([]byte, 4*bs), 0); err != nil {
		t.Fatal(err)
	}
	e.c.Wait()
	if !e.c.GCDue(2*bs, time.Hour, time.Now()) {
		t.Fatal("blocks fetched past the limit must be looked at in the next round")
	}
}
