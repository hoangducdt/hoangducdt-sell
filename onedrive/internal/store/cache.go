package store

import (
	"database/sql"
	"errors"
)

// schemaV2: what of each file's content is on this machine (6.159.4.1).
const schemaV2 = `
CREATE TABLE cache_files (
	drive_id TEXT NOT NULL, id TEXT NOT NULL,
	ctag TEXT NOT NULL,              -- the content version the blocks belong to
	size INTEGER NOT NULL,
	blocks BLOB NOT NULL,            -- bitmap: bit i set = block i is in the cache file
	verified INTEGER NOT NULL DEFAULT 0, -- every block present and the QuickXorHash matched
	PRIMARY KEY (drive_id, id)
);
`

// schemaV3: a lookup by name used the (parent) index and then walked every child of the folder — 3.8 ms in a
// folder of 50 000 files, a listing O(n²); the name joins the index (it also orders Children). The link of
// a shared folder is found by its target without a full scan.
const schemaV3 = `
DROP INDEX IF EXISTS items_parent;
CREATE INDEX items_parent_name ON items (parent_drive, parent_id, name);
CREATE INDEX items_remote ON items (remote_drive, remote_id) WHERE remote_id != '';
`

// CacheFile is the cache record of one file's content.
type CacheFile struct {
	DriveID, ID string
	CTag        string
	Size        int64
	Blocks      []byte
	Verified    bool
}

// Has reports whether block i is cached.
func (c *CacheFile) Has(i int64) bool {
	return i >= 0 && i/8 < int64(len(c.Blocks)) && c.Blocks[i/8]&(1<<(i%8)) != 0
}

// Set marks block i cached.
func (c *CacheFile) Set(i int64) {
	for int64(len(c.Blocks)) <= i/8 {
		c.Blocks = append(c.Blocks, 0)
	}
	c.Blocks[i/8] |= 1 << (i % 8)
}

// Count is the number of cached blocks.
func (c *CacheFile) Count() int64 {
	n := int64(0)
	for _, b := range c.Blocks {
		for ; b != 0; b &= b - 1 {
			n++
		}
	}
	return n
}

// GetCache returns a file's cache record, or nil.
func (t *Tx) GetCache(driveID, id string) (*CacheFile, error) {
	c := CacheFile{DriveID: driveID, ID: id}
	err := t.tx.QueryRowContext(t.ctx, "SELECT ctag, size, blocks, verified FROM cache_files WHERE drive_id = ? AND id = ?", driveID, id).
		Scan(&c.CTag, &c.Size, &c.Blocks, &c.Verified)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return &c, err
}

// PutCache saves a cache record.
func (t *Tx) PutCache(c *CacheFile) error {
	if c.Blocks == nil {
		c.Blocks = []byte{}
	}
	_, err := t.tx.ExecContext(t.ctx, `INSERT INTO cache_files (drive_id, id, ctag, size, blocks, verified) VALUES (?,?,?,?,?,?)
		ON CONFLICT (drive_id, id) DO UPDATE SET ctag = excluded.ctag, size = excluded.size, blocks = excluded.blocks,
		verified = excluded.verified, gone = 0`, // (the last read stays: a file being read was the first GC dropped)
		c.DriveID, c.ID, c.CTag, c.Size, c.Blocks, c.Verified)
	return err
}

// DeleteCache forgets a cache record (the caller removes the file).
// DropCaches forgets every cache record: the contents they told of are not there (another folder).
func (t *Tx) DropCaches() error {
	_, err := t.tx.ExecContext(t.ctx, "DELETE FROM cache_files")
	return err
}

func (t *Tx) DeleteCache(driveID, id string) error {
	_, err := t.tx.ExecContext(t.ctx, "DELETE FROM cache_files WHERE drive_id = ? AND id = ?", driveID, id)
	return err
}
