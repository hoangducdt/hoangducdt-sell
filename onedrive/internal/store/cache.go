package store

import (
	"database/sql"
	"errors"
)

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

const schemaV3 = `
DROP INDEX IF EXISTS items_parent;
CREATE INDEX items_parent_name ON items (parent_drive, parent_id, name);
CREATE INDEX items_remote ON items (remote_drive, remote_id) WHERE remote_id != '';
`

type CacheFile struct {
	DriveID, ID string
	CTag        string
	Size        int64
	Blocks      []byte
	Verified    bool
}

func (c *CacheFile) Has(i int64) bool {
	return i >= 0 && i/8 < int64(len(c.Blocks)) && c.Blocks[i/8]&(1<<(i%8)) != 0
}

func (c *CacheFile) Set(i int64) {
	for int64(len(c.Blocks)) <= i/8 {
		c.Blocks = append(c.Blocks, 0)
	}
	c.Blocks[i/8] |= 1 << (i % 8)
}

func (c *CacheFile) Count() int64 {
	n := int64(0)
	for _, b := range c.Blocks {
		for ; b != 0; b &= b - 1 {
			n++
		}
	}
	return n
}

func (t *Tx) GetCache(driveID, id string) (*CacheFile, error) {
	c := CacheFile{DriveID: driveID, ID: id}
	err := t.tx.QueryRowContext(t.ctx, "SELECT ctag, size, blocks, verified FROM cache_files WHERE drive_id = ? AND id = ?", driveID, id).
		Scan(&c.CTag, &c.Size, &c.Blocks, &c.Verified)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return &c, err
}

func (t *Tx) PutCache(c *CacheFile) error {
	t.cacheTouched = true
	if c.Blocks == nil {
		c.Blocks = []byte{}
	}
	if t.grew != nil {
		old, err := t.GetCache(c.DriveID, c.ID)
		if err != nil {
			return err
		}
		n := c.Count()
		if old != nil {
			n -= old.Count()
		}
		t.grew.Add(n)
	}
	_, err := t.tx.ExecContext(t.ctx, `INSERT INTO cache_files (drive_id, id, ctag, size, blocks, verified) VALUES (?,?,?,?,?,?)
		ON CONFLICT (drive_id, id) DO UPDATE SET ctag = excluded.ctag, size = excluded.size, blocks = excluded.blocks,
		verified = excluded.verified, gone = 0`,
		c.DriveID, c.ID, c.CTag, c.Size, c.Blocks, c.Verified)
	return err
}

func (t *Tx) DropCaches() error {
	t.cacheTouched = true
	_, err := t.tx.ExecContext(t.ctx, "DELETE FROM cache_files")
	return err
}

func (t *Tx) DeleteCache(driveID, id string) error {
	t.cacheTouched = true
	_, err := t.tx.ExecContext(t.ctx, "DELETE FROM cache_files WHERE drive_id = ? AND id = ?", driveID, id)
	return err
}

func (t *Tx) CachedBlocks() (int64, error) {
	rows, err := t.tx.QueryContext(t.ctx, "SELECT blocks FROM cache_files")
	if err != nil {
		return 0, err
	}
	defer rows.Close()
	var n int64
	for rows.Next() {
		var c CacheFile
		if err := rows.Scan(&c.Blocks); err != nil {
			return 0, err
		}
		n += c.Count()
	}
	return n, rows.Err()
}
