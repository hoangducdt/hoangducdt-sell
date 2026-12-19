package daemon

import (
	"context"
	"path/filepath"

	"sell-onedrive/internal/store"
)

// recentMax: how many finished transfers the activity list keeps.
const recentMax = 100

// pendingMax: the most waiting operations listed (the count says how many in all); pendingShown: what
// Settings shows unless "Show all" — asked for each 2 s, so only that much is looked up (P5-6).
const (
	pendingMax   = 500
	pendingShown = 10
)

// activity is the whole list, as OneDrive's own: what waits (queue order), what moves (with progress, in
// status "transfers") and what finished lately (newest first).
func (d *Daemon) activity(ctx context.Context, max int) (map[string]any, error) {
	if max <= 0 {
		max = pendingShown
	}
	max = min(max, pendingMax)
	waiting := 0
	pending := []map[string]any{}
	// (one read for the queue, the items and their paths: a transaction each was ~0.5 ms a row)
	err := d.S.View(ctx, func(tx *store.Tx) error {
		counts, err := tx.QueueCounts()
		if err != nil {
			return err
		}
		for _, n := range counts {
			waiting += n
		}
		q, err := tx.QueueHead(max)
		if err != nil {
			return err
		}
		for _, t := range q {
			if len(pending) == max {
				break
			}
			it, err := tx.Get(t.DriveID, t.ItemID)
			if err != nil || it == nil {
				continue
			}
			path := ""
			if p := tx.Path(it); p != "" {
				path = filepath.Join(d.Mount, p)
			}
			p := map[string]any{"path": path, "kind": t.Kind, "size": it.Size, "attempts": t.Attempts}
			if t.LastError != "" {
				p["failed"] = true
			}
			pending = append(pending, p)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	d.mu.Lock()
	recent := make([]map[string]any, 0, len(d.recent))
	for i := len(d.recent) - 1; i >= 0; i-- {
		recent = append(recent, d.recent[i])
	}
	d.mu.Unlock()
	return map[string]any{"pending": pending, "waiting": waiting, "recent": recent}, nil
}
