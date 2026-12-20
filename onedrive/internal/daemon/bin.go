package daemon

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"time"

	"sell-onedrive/internal/remote"
	"sell-onedrive/internal/store"
)

// ErrGoneFromBin: the item is no longer in OneDrive's recycle bin (emptied, or 30 days passed).
var ErrGoneFromBin = errors.New("no longer in the OneDrive recycle bin")

// deleted lists what was deleted in the cloud lately (here or elsewhere), newest first, as OneDrive's
// recycle bin: each with "drive/id" for undelete.
func (d *Daemon) deleted(ctx context.Context) (map[string]any, error) {
	var es []store.BinEntry
	if err := d.S.View(ctx, func(tx *store.Tx) (err error) { es, err = tx.Bin(200); return }); err != nil {
		return nil, err
	}
	items := make([]map[string]any, 0, len(es))
	for _, e := range es {
		items = append(items, map[string]any{"item": e.DriveID + "/" + e.ID, "path": filepath.Join(d.Mount, e.Path),
			"dir": e.Dir, "size": e.Size, "at": e.At.UTC().Format(time.RFC3339)})
	}
	return map[string]any{"items": items}, nil
}

// undelete brings an item back from the recycle bin to where it was (a drive that can);
// the next sync shows it here.
func (d *Daemon) undelete(ctx context.Context, item string) (map[string]any, error) {
	drive, id, ok := strings.Cut(item, "/")
	var e *store.BinEntry
	if ok {
		if err := d.S.View(ctx, func(tx *store.Tx) (err error) { e, err = tx.BinEntryOf(drive, id); return }); err != nil {
			return nil, err
		}
	}
	if e == nil { // (only what the list holds: no id from elsewhere)
		return nil, errors.New("not in the list of deleted items")
	}
	bin, ok := d.G.(remote.Restorer)
	if !ok {
		return nil, ErrUnsupported
	}
	err := bin.Restore(ctx, remote.Ref{DriveID: drive, ID: id})
	if errors.Is(err, remote.ErrNotFound) {
		_ = d.S.Update(ctx, func(tx *store.Tx) error { return tx.DropBin(drive, id) })
		return nil, ErrGoneFromBin
	}
	if err != nil {
		return nil, err
	}
	if err := d.S.Update(ctx, func(tx *store.Tx) error { return tx.DropBin(drive, id) }); err != nil {
		return nil, err
	}
	d.Wake()
	return map[string]any{"restored": e.Path}, nil
}
