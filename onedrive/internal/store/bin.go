package store

import (
	"database/sql"
	"errors"
	"strings"
	"time"
)

const schemaV6 = `
CREATE TABLE bin (
	drive_id TEXT NOT NULL, id TEXT NOT NULL, path TEXT NOT NULL, dir INTEGER NOT NULL, size INTEGER NOT NULL,
	at INTEGER NOT NULL, PRIMARY KEY (drive_id, id));
CREATE INDEX bin_at ON bin (at);
`

type BinEntry struct {
	DriveID, ID, Path string
	Dir               bool
	Size              int64
	At                time.Time
}

const binKeep = 30 * 24 * time.Hour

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

func (t *Tx) DropBin(driveID, id string) error {
	_, err := t.tx.ExecContext(t.ctx, `DELETE FROM bin WHERE drive_id = ? AND id = ?`, driveID, id)
	return err
}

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
		if cur.ParentID == "" {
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
