package daemon

import (
	"context"

	"sell-onedrive/internal/store"
)

// recentMax: how many finished transfers the activity list keeps.
const recentMax = 100

// pendingMax: the most waiting operations listed (the count says how many in all).
const pendingMax = 500

// activity is the whole list, as OneDrive's own: what waits (queue order), what moves (with progress, in
// status "transfers") and what finished lately (newest first).
func (d *Daemon) activity(ctx context.Context) (map[string]any, error) {
	var q []store.Transfer
	if err := d.S.View(ctx, func(tx *store.Tx) error { var err error; q, err = tx.Queue(); return err }); err != nil {
		return nil, err
	}
	pending := []map[string]any{}
	for _, t := range q {
		if len(pending) == pendingMax {
			break
		}
		var it *store.Item
		_ = d.S.View(ctx, func(tx *store.Tx) error { it, _ = tx.Get(t.DriveID, t.ItemID); return nil })
		if it == nil {
			continue
		}
		p := map[string]any{"path": d.pathOf(it), "kind": t.Kind, "size": it.Size, "attempts": t.Attempts}
		if t.LastError != "" {
			p["failed"] = true
		}
		pending = append(pending, p)
	}
	d.mu.Lock()
	recent := make([]map[string]any, 0, len(d.recent))
	for i := len(d.recent) - 1; i >= 0; i-- {
		recent = append(recent, d.recent[i])
	}
	d.mu.Unlock()
	return map[string]any{"pending": pending, "waiting": len(q), "recent": recent}, nil
}
