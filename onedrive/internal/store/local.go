package store

import (
	"crypto/rand"
	"encoding/hex"
	"strings"
)

// schemaV4: changes made on this machine (6.159.5): deletions and renames not yet in the cloud, and the
// upload session of each queued upload.
const schemaV4 = `
ALTER TABLE items ADD COLUMN local_deleted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE items ADD COLUMN local_meta INTEGER NOT NULL DEFAULT 0;
ALTER TABLE transfers ADD COLUMN upload_url TEXT NOT NULL DEFAULT '';
ALTER TABLE transfers ADD COLUMN offset INTEGER NOT NULL DEFAULT 0;
ALTER TABLE transfers ADD COLUMN src_size INTEGER NOT NULL DEFAULT 0;
ALTER TABLE transfers ADD COLUMN src_mtime INTEGER NOT NULL DEFAULT 0;
ALTER TABLE transfers ADD COLUMN next_try INTEGER NOT NULL DEFAULT 0;
`

// LocalPrefix starts the ID of an item made here and not yet in the cloud.
const LocalPrefix = "local:"

// NewLocalID returns a fresh ID for an item made here.
func NewLocalID() string {
	var b [12]byte
	_, _ = rand.Read(b[:])
	return LocalPrefix + hex.EncodeToString(b[:])
}

// IsLocal reports whether the item exists only here (made here, never uploaded).
func (it *Item) IsLocal() bool { return strings.HasPrefix(it.ID, LocalPrefix) }

// LocalChanges lists the items whose file here is the true copy: changed, orphaned or made here.
func (t *Tx) LocalChanges() ([]*Item, error) {
	return t.items("WHERE dirty = 1 OR orphan = 1 OR id LIKE ? ORDER BY drive_id, id", LocalPrefix+"%")
}

// VisibleChildren lists a folder as the file system shows it (deletions made here hidden).
func (t *Tx) VisibleChildren(driveID, id string) ([]*Item, error) {
	return t.items("WHERE parent_drive = ? AND parent_id = ? AND local_deleted = 0 ORDER BY name", driveID, id)
}

// Rekey gives an item made here its cloud ID once uploaded: the row, its children, its cache record and its
// queued operations follow; the inode stays.
func (t *Tx) Rekey(driveID, oldID, newID string) error {
	for _, q := range []string{
		"UPDATE items SET id = ? WHERE drive_id = ? AND id = ?",
		"UPDATE items SET parent_id = ? WHERE parent_drive = ? AND parent_id = ?",
		"UPDATE cache_files SET id = ? WHERE drive_id = ? AND id = ?",
		"UPDATE transfers SET item_id = ? WHERE drive_id = ? AND item_id = ?",
	} {
		if _, err := t.tx.ExecContext(t.ctx, q, newID, driveID, oldID); err != nil {
			return err
		}
	}
	return nil
}

// Subtree counts an item and everything under it.
func (t *Tx) Subtree(driveID, id string) (int, error) {
	var n int
	err := t.tx.QueryRowContext(t.ctx, `WITH RECURSIVE sub(d, i) AS (
		SELECT ?, ? UNION ALL
		SELECT items.drive_id, items.id FROM items JOIN sub ON items.parent_drive = sub.d AND items.parent_id = sub.i)
		SELECT count(*) FROM sub`, driveID, id).Scan(&n)
	return n, err
}

// Meta reads a number kept in the store (0 when unset).
func (t *Tx) Meta(key string) (int64, error) {
	var v int64
	err := t.tx.QueryRowContext(t.ctx, "SELECT value FROM meta WHERE key = ?", key).Scan(&v)
	if err != nil && strings.Contains(err.Error(), "no rows") {
		return 0, nil
	}
	return v, err
}

// SetMeta keeps a number in the store.
func (t *Tx) SetMeta(key string, v int64) error {
	_, err := t.tx.ExecContext(t.ctx, "INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, v)
	return err
}

// Keys of Meta.
const (
	MetaContentsID       = "contents_id"       // the folder of contents the cache records tell of (content.New)
	MetaDeletesHeld      = "deletes_held"      // items the queue holds back (mass deletion), for the status
	MetaDeletesConfirmed = "deletes_confirmed" // deletions queued up to this transfer ID were confirmed
	MetaDeletesUpTo      = "deletes_up_to"     // the last deletion counted in the held number (what a confirm covers)
)
