package store

import "time"

// schemaV5: when each cached file was last read (least recently used goes first when the cache is over its
// limit) and since when its item is gone from the cloud (its cache is kept a while, then dropped).
const schemaV5 = `
ALTER TABLE cache_files ADD COLUMN atime INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cache_files ADD COLUMN gone INTEGER NOT NULL DEFAULT 0;
`

// CacheEntry is a cache record with what eviction needs of its item.
type CacheEntry struct {
	DriveID, ID string
	Blocks      int64     // blocks present
	ATime       time.Time // last read (zero: never recorded)
	Gone        time.Time // first seen without an item (zero: the item exists)
	HasItem     bool
	Keep        bool // pinned, changed here, made here or orphan: never evicted
}

// CacheEntries lists every cache record, least recently used first.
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

// TouchCache records a read of a cached file.
func (t *Tx) TouchCache(driveID, id string, at time.Time) error {
	_, err := t.tx.ExecContext(t.ctx, "UPDATE cache_files SET atime = ? WHERE drive_id = ? AND id = ?", at.UnixNano(), driveID, id)
	return err
}

// MarkGone records when a cache record was first seen without its item.
func (t *Tx) MarkGone(driveID, id string, at time.Time) error {
	_, err := t.tx.ExecContext(t.ctx, "UPDATE cache_files SET gone = ? WHERE drive_id = ? AND id = ? AND gone = 0", at.UnixNano(), driveID, id)
	return err
}

// SetPinned pins or unpins an item and everything under it; it returns the files of the subtree (for
// downloading what pinning now needs).
func (t *Tx) SetPinned(driveID, id string, pinned bool) ([]*Item, error) {
	if _, err := t.tx.ExecContext(t.ctx, `WITH RECURSIVE sub(d, i) AS (
		SELECT ?, ? UNION ALL
		SELECT items.drive_id, items.id FROM items JOIN sub ON items.parent_drive = sub.d AND items.parent_id = sub.i)
		UPDATE items SET pinned = ? WHERE (drive_id, id) IN (SELECT d, i FROM sub)`, driveID, id, pinned); err != nil {
		return nil, err
	}
	return t.SubtreeFiles(driveID, id)
}

// SubtreeFiles lists the files at or under an item (deletions made here left out).
func (t *Tx) SubtreeFiles(driveID, id string) ([]*Item, error) {
	return t.items(`WHERE (drive_id, id) IN (WITH RECURSIVE sub(d, i) AS (
		SELECT ?, ? UNION ALL
		SELECT items.drive_id, items.id FROM items JOIN sub ON items.parent_drive = sub.d AND items.parent_id = sub.i)
		SELECT d, i FROM sub) AND dir = 0 AND local_deleted = 0 ORDER BY inode`, driveID, id)
}
