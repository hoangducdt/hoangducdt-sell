package daemon

import (
	"context"
	"path/filepath"

	"sell-onedrive/internal/store"
)

const recentMax = 100

const (
	pendingMax   = 500
	pendingShown = 10
)

func (d *Daemon) activity(ctx context.Context, max int) (map[string]any, error) {
	if max <= 0 {
		max = pendingShown
	}
	max = min(max, pendingMax)
	waiting := 0
	pending := []map[string]any{}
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
