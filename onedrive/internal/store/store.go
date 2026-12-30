package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync/atomic"
	"time"

	_ "modernc.org/sqlite"
)

const (
	Online    = "online"
	Hydrating = "hydrating"
	Available = "available"
)

const RootInode = 1

type Item struct {
	DriveID, ID           string
	ParentDrive, ParentID string
	Name                  string
	Dir                   bool
	Size                  int64
	ETag, CTag, QuickXor  string
	MTime                 time.Time
	RemoteDrive, RemoteID string
	Scope                 string
	Gen                   int64
	Inode                 uint64
	Content               string
	Pinned                bool
	Dirty                 bool
	Conflict              bool
	Orphan                bool
	LocalDeleted          bool
	ReadOnly              bool
	LocalMeta             bool
}

type Scope struct {
	Key         string
	DriveID     string
	ItemID      string
	DeltaLink   string
	Cursor      string
	Gen         int64
	Enumerating bool
}

const (
	KindDownload = "download"
	KindUpload   = "upload"
	KindMkdir    = "mkdir"
	KindMove     = "move"
	KindDelete   = "delete"
)

type Transfer struct {
	ID              int64
	DriveID, ItemID string
	Kind            string
	Attempts        int
	LastError       string
	Created         time.Time
	UploadURL       string
	Offset          int64
	SrcSize         int64
	SrcMTime        int64
	NextTry         int64
}

type Store struct {
	cacheGrew   atomic.Int64
	cacheRev    atomic.Int64
	db, ro      *sql.DB
	writes      atomic.Int64
	readOnly    bool
	commitFault atomic.Pointer[func() error]
}

var migrations = []string{schemaV1, schemaV2, schemaV3, schemaV4, schemaV5, schemaV6, schemaV7, schemaV8, schemaV9}

var schemaVersion = len(migrations)

const schemaV9 = `CREATE INDEX items_changing ON items (parent_drive, parent_id) WHERE dirty = 1 OR orphan = 1 OR conflict = 1;`

const schemaV8 = `ALTER TABLE items ADD COLUMN read_only INTEGER NOT NULL DEFAULT 0;`

const schemaV7 = `
UPDATE transfers SET last_error =
	substr(last_error, 1, instr(last_error, '?') - 1) ||
	CASE WHEN instr(substr(last_error, instr(last_error, '?')), '"') > 0
		THEN substr(substr(last_error, instr(last_error, '?')), instr(substr(last_error, instr(last_error, '?')), '"'))
		ELSE '' END
WHERE instr(last_error, 'tempauth=') > 0 AND instr(last_error, '?') > 0
	AND instr(last_error, '?') < instr(last_error, 'tempauth=');
`

const schemaV1 = `
CREATE TABLE items (
	drive_id TEXT NOT NULL, id TEXT NOT NULL,
	parent_drive TEXT NOT NULL DEFAULT '', parent_id TEXT NOT NULL DEFAULT '',
	name TEXT NOT NULL, dir INTEGER NOT NULL, size INTEGER NOT NULL DEFAULT 0,
	etag TEXT NOT NULL DEFAULT '', ctag TEXT NOT NULL DEFAULT '', qxh TEXT NOT NULL DEFAULT '',
	mtime INTEGER NOT NULL DEFAULT 0,
	remote_drive TEXT NOT NULL DEFAULT '', remote_id TEXT NOT NULL DEFAULT '',
	scope TEXT NOT NULL, gen INTEGER NOT NULL DEFAULT 0,
	inode INTEGER NOT NULL UNIQUE,
	content TEXT NOT NULL DEFAULT 'online',
	pinned INTEGER NOT NULL DEFAULT 0, dirty INTEGER NOT NULL DEFAULT 0,
	conflict INTEGER NOT NULL DEFAULT 0, orphan INTEGER NOT NULL DEFAULT 0,
	PRIMARY KEY (drive_id, id)
);
CREATE INDEX items_parent ON items (parent_drive, parent_id);
CREATE INDEX items_scope ON items (scope, gen);
CREATE TABLE scopes (
	key TEXT PRIMARY KEY, drive_id TEXT NOT NULL DEFAULT '', item_id TEXT NOT NULL DEFAULT '',
	delta_link TEXT NOT NULL DEFAULT '', cursor TEXT NOT NULL DEFAULT '',
	gen INTEGER NOT NULL DEFAULT 0, enumerating INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE transfers (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	drive_id TEXT NOT NULL, item_id TEXT NOT NULL, kind TEXT NOT NULL,
	attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL,
	UNIQUE (drive_id, item_id, kind)
);
CREATE TABLE meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
INSERT INTO meta (key, value) VALUES ('next_inode', 2);
`

func Open(path string) (*Store, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, err
	}
	f, err := os.OpenFile(path, os.O_RDWR|os.O_CREATE, 0o600)
	if err != nil {
		return nil, err
	}
	f.Close()
	if err := os.Chmod(path, 0o600); err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", path+"?_pragma=journal_mode(WAL)&_pragma=synchronous(FULL)"+
		"&_pragma=busy_timeout(10000)&_pragma=foreign_keys(1)&_txlock=immediate")
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	s := &Store{db: db}
	if err := s.migrate(); err != nil {
		db.Close()
		return nil, err
	}
	ro, err := sql.Open("sqlite", path+"?_pragma=busy_timeout(10000)&_pragma=query_only(1)&_pragma=cache_size(-4000)")
	if err != nil {
		db.Close()
		return nil, err
	}
	ro.SetMaxOpenConns(8)
	ro.SetMaxIdleConns(8)
	s.ro = ro
	return s, nil
}

func OpenRead(path string) (*Store, error) {
	if _, err := os.Stat(path); err != nil {
		return nil, err
	}
	ro, err := sql.Open("sqlite", path+"?_pragma=busy_timeout(10000)&_pragma=query_only(1)&_pragma=cache_size(-4000)")
	if err != nil {
		return nil, err
	}
	var v int
	if err := ro.QueryRow("PRAGMA user_version").Scan(&v); err != nil {
		ro.Close()
		return nil, err
	}
	if v != schemaVersion {
		ro.Close()
		return nil, fmt.Errorf("store: database version %d, this program reads %d", v, schemaVersion)
	}
	ro.SetMaxOpenConns(2)
	return &Store{db: ro, readOnly: true}, nil
}

func (s *Store) CacheGrew() int64 { return s.cacheGrew.Load() }

func (s *Store) CacheRevision() int64 { return s.cacheRev.Load() }

func (s *Store) Close() error {
	if s.ro != nil {
		s.ro.Close()
	}
	return s.db.Close()
}

func (s *Store) migrate() error {
	var v int
	if err := s.db.QueryRow("PRAGMA user_version").Scan(&v); err != nil {
		return err
	}
	switch {
	case v == schemaVersion:
		return nil
	case v > schemaVersion:
		return fmt.Errorf("store: database version %d is newer than this daemon (%d)", v, schemaVersion)
	}
	return s.Update(context.Background(), func(tx *Tx) error {
		for i := v; i < schemaVersion; i++ {
			if _, err := tx.tx.Exec(migrations[i]); err != nil {
				return fmt.Errorf("store: migration to version %d: %w", i+1, err)
			}
		}
		_, err := tx.tx.Exec(fmt.Sprintf("PRAGMA user_version = %d", schemaVersion))
		return err
	})
}

type Tx struct {
	tx   *sql.Tx
	ctx  context.Context
	undo []func()
	grew *atomic.Int64

	cacheTouched bool
}

func (t *Tx) OnRollback(fn func()) { t.undo = append(t.undo, fn) }

func (t *Tx) rolledBack() {
	for i := len(t.undo) - 1; i >= 0; i-- {
		t.undo[i]()
	}
}

func (s *Store) Update(ctx context.Context, fn func(*Tx) error) error {
	if s.readOnly {
		return errors.New("store: opened for reading only")
	}
	t, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	tx := &Tx{tx: t, ctx: ctx, grew: &s.cacheGrew}
	if err := fn(tx); err != nil {
		_ = t.Rollback()
		tx.rolledBack()
		return err
	}
	if f := s.commitFault.Load(); f != nil {
		if err := (*f)(); err != nil {
			_ = t.Rollback()
			tx.rolledBack()
			return err
		}
	}
	if err := t.Commit(); err != nil {
		_ = t.Rollback()
		tx.rolledBack()
		return err
	}
	s.writes.Add(1)
	if tx.cacheTouched {
		s.cacheRev.Add(1)
	}
	return nil
}

func (s *Store) FaultCommits(f func() error) {
	if f == nil {
		s.commitFault.Store(nil)
		return
	}
	s.commitFault.Store(&f)
}

func (s *Store) Writes() int64 { return s.writes.Load() }

func (s *Store) View(ctx context.Context, fn func(*Tx) error) error {
	ro := s.ro
	if ro == nil {
		ro = s.db
	}
	t, err := ro.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return err
	}
	defer t.Rollback()
	return fn(&Tx{tx: t, ctx: ctx})
}

const itemCols = `drive_id, id, parent_drive, parent_id, name, dir, size, etag, ctag, qxh, mtime,
	remote_drive, remote_id, scope, gen, inode, content, pinned, dirty, conflict, orphan, local_deleted, local_meta, read_only`

type scanner interface{ Scan(...any) error }

func scanItem(r scanner) (*Item, error) {
	var it Item
	var mtime int64
	if err := r.Scan(&it.DriveID, &it.ID, &it.ParentDrive, &it.ParentID, &it.Name, &it.Dir, &it.Size,
		&it.ETag, &it.CTag, &it.QuickXor, &mtime, &it.RemoteDrive, &it.RemoteID, &it.Scope, &it.Gen,
		&it.Inode, &it.Content, &it.Pinned, &it.Dirty, &it.Conflict, &it.Orphan, &it.LocalDeleted, &it.LocalMeta, &it.ReadOnly); err != nil {
		return nil, err
	}
	if mtime != 0 {
		it.MTime = time.Unix(0, mtime).UTC()
	}
	return &it, nil
}

func (t *Tx) items(query string, args ...any) ([]*Item, error) {
	rows, err := t.tx.QueryContext(t.ctx, "SELECT "+itemCols+" FROM items "+query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []*Item
	for rows.Next() {
		it, err := scanItem(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

func (t *Tx) Get(driveID, id string) (*Item, error) {
	it, err := scanItem(t.tx.QueryRowContext(t.ctx, "SELECT "+itemCols+" FROM items WHERE drive_id = ? AND id = ?", driveID, id))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return it, err
}

func (t *Tx) ByInode(ino uint64) (*Item, error) {
	it, err := scanItem(t.tx.QueryRowContext(t.ctx, "SELECT "+itemCols+" FROM items WHERE inode = ?", ino))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return it, err
}

func (t *Tx) NamedIn(driveID, id, name string) ([]*Item, error) {
	return t.items("WHERE parent_drive = ? AND parent_id = ? AND name = ?", driveID, id, name)
}

func (t *Tx) Children(driveID, id string) ([]*Item, error) {
	return t.items("WHERE parent_drive = ? AND parent_id = ? ORDER BY name", driveID, id)
}

func (t *Tx) Child(driveID, id, name string) (*Item, error) {
	it, err := scanItem(t.tx.QueryRowContext(t.ctx, "SELECT "+itemCols+" FROM items WHERE parent_drive = ? AND parent_id = ? AND name = ? AND local_deleted = 0", driveID, id, name))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return it, err
}

func (t *Tx) Link(remoteDrive, remoteID string) (*Item, error) {
	it, err := scanItem(t.tx.QueryRowContext(t.ctx, "SELECT "+itemCols+" FROM items WHERE remote_drive = ? AND remote_id = ? LIMIT 1", remoteDrive, remoteID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return it, err
}

func (t *Tx) NotSeen(scope string, gen int64) ([]*Item, error) {
	return t.items("WHERE scope = ? AND gen < ? ORDER BY inode", scope, gen)
}

func (t *Tx) InScope(scope string) ([]*Item, error) {
	return t.items("WHERE scope = ? ORDER BY inode", scope)
}

func (t *Tx) Put(it *Item) error {
	if it.Inode == 0 {
		if err := t.tx.QueryRowContext(t.ctx, "UPDATE meta SET value = value + 1 WHERE key = 'next_inode' RETURNING value - 1").Scan(&it.Inode); err != nil {
			return fmt.Errorf("store: next inode: %w", err)
		}
	}
	if it.Content == "" {
		it.Content = Online
	}
	var mtime int64
	if !it.MTime.IsZero() {
		mtime = it.MTime.UnixNano()
	}
	_, err := t.tx.ExecContext(t.ctx, "INSERT OR REPLACE INTO items ("+itemCols+") VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
		it.DriveID, it.ID, it.ParentDrive, it.ParentID, it.Name, it.Dir, it.Size, it.ETag, it.CTag, it.QuickXor, mtime,
		it.RemoteDrive, it.RemoteID, it.Scope, it.Gen, it.Inode, it.Content, it.Pinned, it.Dirty, it.Conflict, it.Orphan, it.LocalDeleted, it.LocalMeta, it.ReadOnly)
	return err
}

func (t *Tx) Delete(driveID, id string) error {
	if _, err := t.tx.ExecContext(t.ctx, "DELETE FROM items WHERE drive_id = ? AND id = ?", driveID, id); err != nil {
		return err
	}
	_, err := t.tx.ExecContext(t.ctx, "DELETE FROM transfers WHERE drive_id = ? AND item_id = ?", driveID, id)
	return err
}

func (t *Tx) GetScope(key string) (*Scope, error) {
	var s Scope
	err := t.tx.QueryRowContext(t.ctx, "SELECT key, drive_id, item_id, delta_link, cursor, gen, enumerating FROM scopes WHERE key = ?", key).
		Scan(&s.Key, &s.DriveID, &s.ItemID, &s.DeltaLink, &s.Cursor, &s.Gen, &s.Enumerating)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return &s, err
}

func (t *Tx) Scopes() ([]string, error) {
	rows, err := t.tx.QueryContext(t.ctx, "SELECT key FROM scopes ORDER BY key != 'me', key")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var k string
		if err := rows.Scan(&k); err != nil {
			return nil, err
		}
		out = append(out, k)
	}
	return out, rows.Err()
}

func (t *Tx) PutScope(s *Scope) error {
	_, err := t.tx.ExecContext(t.ctx, "INSERT OR REPLACE INTO scopes (key, drive_id, item_id, delta_link, cursor, gen, enumerating) VALUES (?,?,?,?,?,?,?)",
		s.Key, s.DriveID, s.ItemID, s.DeltaLink, s.Cursor, s.Gen, s.Enumerating)
	return err
}

func (t *Tx) DeleteScope(key string) error {
	_, err := t.tx.ExecContext(t.ctx, "DELETE FROM scopes WHERE key = ?", key)
	return err
}

func (t *Tx) Enqueue(driveID, itemID, kind string) error {
	_, err := t.tx.ExecContext(t.ctx, "INSERT OR IGNORE INTO transfers (drive_id, item_id, kind, created) VALUES (?,?,?,?)",
		driveID, itemID, kind, time.Now().UnixNano())
	return err
}

const transferCols = "id, drive_id, item_id, kind, attempts, last_error, created, upload_url, offset, src_size, src_mtime, next_try"

func (t *Tx) transfers(where string, args ...any) ([]Transfer, error) {
	return t.transfersTail(where, "", args...)
}

func (t *Tx) transfersTail(where, tail string, args ...any) ([]Transfer, error) {
	rows, err := t.tx.QueryContext(t.ctx, "SELECT "+transferCols+" FROM transfers "+where+" ORDER BY id "+tail, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Transfer
	for rows.Next() {
		var tr Transfer
		var created int64
		if err := rows.Scan(&tr.ID, &tr.DriveID, &tr.ItemID, &tr.Kind, &tr.Attempts, &tr.LastError, &created,
			&tr.UploadURL, &tr.Offset, &tr.SrcSize, &tr.SrcMTime, &tr.NextTry); err != nil {
			return nil, err
		}
		tr.Created = time.Unix(0, created)
		out = append(out, tr)
	}
	return out, rows.Err()
}

func (t *Tx) Transfers(kind string) ([]Transfer, error) { return t.transfers("WHERE kind = ?", kind) }

func (t *Tx) Queue() ([]Transfer, error) { return t.transfers("") }

func (t *Tx) QueueHead(n int) ([]Transfer, error) { return t.transfersTail("", "LIMIT ?", n) }

func (t *Tx) Transfer(id int64) (*Transfer, error) {
	q, err := t.transfers("WHERE id = ?", id)
	if err != nil || len(q) == 0 {
		return nil, err
	}
	return &q[0], nil
}

func (t *Tx) QueueCounts() (map[string]int, error) {
	rows, err := t.tx.QueryContext(t.ctx, "SELECT kind, count(*) FROM transfers GROUP BY kind")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]int{}
	for rows.Next() {
		var k string
		var n int
		if err := rows.Scan(&k, &n); err != nil {
			return nil, err
		}
		out[k] = n
	}
	return out, rows.Err()
}

func (t *Tx) Failing(limit int) ([]Transfer, error) {
	return t.transfersTail("WHERE attempts > 0", "LIMIT ?", limit)
}

func (t *Tx) ItemTransfers(driveID, itemID string) ([]Transfer, error) {
	return t.transfers("WHERE drive_id = ? AND item_id = ?", driveID, itemID)
}

func (t *Tx) UpdateTransfer(tr *Transfer) error {
	_, err := t.tx.ExecContext(t.ctx, "UPDATE transfers SET attempts = ?, last_error = ?, upload_url = ?, offset = ?, src_size = ?, src_mtime = ?, next_try = ? WHERE id = ?",
		tr.Attempts, tr.LastError, tr.UploadURL, tr.Offset, tr.SrcSize, tr.SrcMTime, tr.NextTry, tr.ID)
	return err
}

func (t *Tx) Dequeue(driveID, itemID, kind string) error {
	_, err := t.tx.ExecContext(t.ctx, "DELETE FROM transfers WHERE drive_id = ? AND item_id = ? AND kind = ?", driveID, itemID, kind)
	return err
}
