package store

import (
	"database/sql"
	"errors"
	"strings"
	"time"
)

// schemaV6: what was deleted in the cloud lately — by this machine or elsewhere (delta) — so it can be
// brought back from OneDrive's recycle bin (6.159.11.6: Graph lists no recycle bin for Personal, but
// restores an item by its id).
const schemaV6 = `
CREATE TABLE bin (
	drive_id TEXT NOT NULL, id TEXT NOT NULL, path TEXT NOT NULL, dir INTEGER NOT NULL, size INTEGER NOT NULL,
	at INTEGER NOT NULL, PRIMARY KEY (drive_id, id));
CREATE INDEX bin_at ON bin (at);
`

// BinEntry is one item deleted in the cloud: its path under the mount when it went.
type BinEntry struct {
	DriveID, ID, Path string
	Dir               bool
	Size              int64
	At                time.Time
}

// binKeep: OneDrive keeps deleted items 30 days (Personal), the list no longer
const binKeep = 30 * 24 * time.Hour

// AddBin records an item deleted in the cloud (path: under the mount; "" — not placed — is not kept).
func (t *Tx) AddBin(it *Item, path string, at time.Time) error {
	if path == "" || it.IsLocal() {
		return nil
	}
	_, err := t.tx.ExecContext(t.ctx, `INSERT OR REPLACE INTO bin (drive_id, id, path, dir, size, at) VALUES (?, ?, ?, ?, ?, ?)`,
		it.DriveID, it.ID, path, it.Dir, it.Size, at.UnixNano())
	if err != nil {
		return err
	}
	_, err = t.tx.ExecContext(t.ctx, `DELETE FROM bin WHERE at < ?`, at.Add(-binKeep).UnixNano())
	return err
}

// Bin lists what was deleted lately, newest first (at most limit).
func (t *Tx) Bin(limit int) ([]BinEntry, error) {
	rows, err := t.tx.QueryContext(t.ctx, `SELECT drive_id, id, path, dir, size, at FROM bin ORDER BY at DESC LIMIT ?`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []BinEntry
	for rows.Next() {
		var e BinEntry
		var at int64
		if err := rows.Scan(&e.DriveID, &e.ID, &e.Path, &e.Dir, &e.Size, &at); err != nil {
			return nil, err
		}
		e.At = time.Unix(0, at)
		out = append(out, e)
	}
	return out, rows.Err()
}

// BinEntryOf is one entry by id (nil when not listed).
func (t *Tx) BinEntryOf(driveID, id string) (*BinEntry, error) {
	var e BinEntry
	var at int64
	err := t.tx.QueryRowContext(t.ctx, `SELECT drive_id, id, path, dir, size, at FROM bin WHERE drive_id = ? AND id = ?`, driveID, id).
		Scan(&e.DriveID, &e.ID, &e.Path, &e.Dir, &e.Size, &at)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	e.At = time.Unix(0, at)
	return &e, nil
}

// DropBin forgets an entry (brought back, or gone from the recycle bin).
func (t *Tx) DropBin(driveID, id string) error {
	_, err := t.tx.ExecContext(t.ctx, `DELETE FROM bin WHERE drive_id = ? AND id = ?`, driveID, id)
	return err
}

// Path is an item's path under the mount, "/"-separated, "" for the root or when it cannot be placed (a
// shared folder's top is shown where its link is).
func (t *Tx) Path(it *Item) string {
	var parts []string
	cur := it
	for i := 0; i < 512 && cur != nil; i++ {
		if cur.Inode == RootInode {
			for l, r := 0, len(parts)-1; l < r; l, r = l+1, r-1 {
				parts[l], parts[r] = parts[r], parts[l]
			}
			return strings.Join(parts, "/")
		}
		if cur.ParentID == "" { // the top of a shared folder: shown where its link is
			l, err := t.Link(cur.DriveID, cur.ID)
			if err != nil || l == nil {
				return ""
			}
			cur = l
			continue
		}
		parts = append(parts, cur.Name)
		p, err := t.Get(cur.ParentDrive, cur.ParentID)
		if err != nil {
			return ""
		}
		cur = p
	}
	return ""
}
