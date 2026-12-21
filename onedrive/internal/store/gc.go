package store

import "time"

const schemaV5 = `
ALTER TABLE cache_files ADD COLUMN atime INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cache_files ADD COLUMN gone INTEGER NOT NULL DEFAULT 0;
`

type CacheEntry struct {
	DriveID, ID string
	Blocks      int64
	ATime       time.Time
	Gone        time.Time
	HasItem     bool
	Keep        bool
}

func (t *Tx) CacheEntries() ([]CacheEntry, error) {
	rows, err := t.tx.QueryContext(t.ctx, `SELECT c.drive_id, c.id, c.blocks, c.atime, c.gone, i.id IS NOT NULL,
		COALESCE(i.pinned OR i.dirty OR i.orphan OR i.id LIKE 'local:%', 0)
		FROM cache_files c LEFT JOIN items i ON i.drive_id = c.drive_id AND i.id = c.id ORDER BY c.atime`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []CacheEntry
	for rows.Next() {
		var e CacheEntry
		var bitmap []byte
		var atime, gone int64
		if err := rows.Scan(&e.DriveID, &e.ID, &bitmap, &atime, &gone, &e.HasItem, &e.Keep); err != nil {
			return nil, err
		}
		e.Blocks = (&CacheFile{Blocks: bitmap}).Count()
		if atime != 0 {
			e.ATime = time.Unix(0, atime)
		}
		if gone != 0 {
			e.Gone = time.Unix(0, gone)
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

func (t *Tx) TouchCache(driveID, id string, at time.Time) error {
	_, err := t.tx.ExecContext(t.ctx, "UPDATE cache_files SET atime = ? WHERE drive_id = ? AND id = ?", at.UnixNano(), driveID, id)
	return err
}

func (t *Tx) MarkGone(driveID, id string, at time.Time) error {
	_, err := t.tx.ExecContext(t.ctx, "UPDATE cache_files SET gone = ? WHERE drive_id = ? AND id = ? AND gone = 0", at.UnixNano(), driveID, id)
	return err
}

func (t *Tx) SetPinned(driveID, id string, pinned bool) ([]*Item, error) {
	if _, err := t.tx.ExecContext(t.ctx, `WITH RECURSIVE sub(d, i) AS (
		SELECT ?, ? UNION ALL
		SELECT items.drive_id, items.id FROM items JOIN sub ON items.parent_drive = sub.d AND items.parent_id = sub.i)
		UPDATE items SET pinned = ? WHERE (drive_id, id) IN (SELECT d, i FROM sub)`, driveID, id, pinned); err != nil {
		return nil, err
	}
	return t.SubtreeFiles(driveID, id)
}

func (t *Tx) SubtreeFiles(driveID, id string) ([]*Item, error) {
	return t.items(`WHERE (drive_id, id) IN (WITH RECURSIVE sub(d, i) AS (
		SELECT ?, ? UNION ALL
		SELECT items.drive_id, items.id FROM items JOIN sub ON items.parent_drive = sub.d AND items.parent_id = sub.i)
		SELECT d, i FROM sub) AND dir = 0 AND local_deleted = 0 ORDER BY inode`, driveID, id)
}
