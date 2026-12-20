// Package store is the daemon's source of truth: one SQLite database (WAL, synchronous=FULL, 0600) holding
// every item with its stable inode and local state, the delta position of every scope (saved in the same
// transaction as the items of the page it came with) and the transfer queue. Nothing the daemon promises
// the kernel or the user lives only in memory (docs/6.159.1-onedrive-design.md, decisions 1, 4, 8).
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

	_ "modernc.org/sqlite" // pure Go: no cgo, builds anywhere Go does
)

// Content states of an item.
const (
	Online    = "online"    // only in the cloud
	Hydrating = "hydrating" // being downloaded
	Available = "available" // a copy is on this machine (may be freed unless pinned)
)

// RootInode is the inode of the user's own drive root (the mount point).
const RootInode = 1

// Item is one file or folder.
type Item struct {
	DriveID, ID           string // normalised (graph.NormalizeDriveID / NormalizeItemID)
	ParentDrive, ParentID string // "" for a drive root
	Name                  string
	Dir                   bool
	Size                  int64
	ETag, CTag, QuickXor  string // the server version the local copy is based on (QuickXor: its hash, the provider's — remote.Item.Hash)
	MTime                 time.Time
	RemoteDrive, RemoteID string // a shared folder added to the drive: its contents live there
	Scope                 string // the delta scope that reports this item
	Gen                   int64  // the scope's enumeration generation when last seen
	Inode                 uint64 // stable for the item's life, never reused
	Content               string // Online / Hydrating / Available
	Pinned                bool   // always keep on this machine
	Dirty                 bool   // changed here, not uploaded yet
	Conflict              bool   // changed here and in the cloud: both are kept (6.159.5)
	Orphan                bool   // deleted in the cloud while changed here: upload as a new item
	LocalDeleted          bool   // deleted here, not yet in the cloud: hidden, delta must not bring it back
	ReadOnly              bool   // cannot be changed from here (remote.Item.ReadOnly)
	LocalMeta             bool   // renamed / moved here, not yet in the cloud: delta keeps the local name
}

// Scope is one delta enumeration: "me" (the user's drive) or a shared folder ("shared:<itemID>").
type Scope struct {
	Key         string
	DriveID     string
	ItemID      string // the folder enumerated ("" for "me": the root)
	DeltaLink   string // where the next incremental sync starts
	Cursor      string // nextLink of an enumeration in progress (resumes after a crash)
	Gen         int64  // bumped at each full enumeration
	Enumerating bool   // a full enumeration is in progress: items not seen by its end are gone
}

// Transfer kinds: what the queue does to the cloud (or from it).
const (
	KindDownload = "download"
	KindUpload   = "upload" // a file's content (new or changed)
	KindMkdir    = "mkdir"  // a folder made here
	KindMove     = "move"   // a rename / move made here
	KindDelete   = "delete" // a deletion made here
)

// Transfer is a queued operation.
type Transfer struct {
	ID              int64
	DriveID, ItemID string
	Kind            string
	Attempts        int
	LastError       string
	Created         time.Time
	UploadURL       string // an upload session in progress (resumed after errors and restarts)
	Offset          int64  // bytes the session has
	SrcSize         int64  // the local file when the session began: it changed → start again
	SrcMTime        int64
	NextTry         int64 // unix nanoseconds; 0 = now
}

// Store is the database: one connection for writes (they queue in Go, not in SQLite's busy loop) and a
// pool of read-only ones (WAL: readers never wait for the writer nor for each other).
type Store struct {
	db, ro      *sql.DB
	writes      atomic.Int64                 // committed writes (Writes)
	readOnly    bool                         // OpenRead: Update refused
	commitFault atomic.Pointer[func() error] // FaultCommits (tests)
}

// migrations[i] takes the database from version i to i+1; schemaVersion = len(migrations).
var migrations = []string{schemaV1, schemaV2, schemaV3, schemaV4, schemaV5, schemaV6, schemaV7, schemaV8}

var schemaVersion = len(migrations)

// schemaV8 (6.160.4): items that cannot be changed from here.
const schemaV8 = `ALTER TABLE items ADD COLUMN read_only INTEGER NOT NULL DEFAULT 0;`

// schemaV7 (6.159.13): errors kept before graph.NetError left the URL's query out still carry a download /
// upload token (…?…tempauth=…), shown by status and Settings until the item went through. The query is cut:
// from the first "?" to the quote that closes the URL ("…aspx?…": …), or to the end when unquoted.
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

// Open opens (creating if needed) the database at path: the directory 0700, the file 0600.
func Open(path string) (*Store, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, err
	}
	// create it 0600 first: SQLite would make it (and its -wal / -shm, which copy its mode) 0644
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
	ro, err := sql.Open("sqlite", path+"?_pragma=busy_timeout(10000)&_pragma=query_only(1)&_pragma=cache_size(-4000)") // (8 of them: audit 6.159.10 P5-1)
	if err != nil {
		db.Close()
		return nil, err
	}
	ro.SetMaxOpenConns(8)
	ro.SetMaxIdleConns(8)
	s.ro = ro
	return s, nil
}

// OpenRead opens the database for reading only, as it is: never made, never migrated — the commands that
// only look (status) must not change it under a running daemon, maybe of the version before (audit
// 6.159.10 F-29). A database of another version is refused.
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

// Close closes the database.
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
	return s.Update(context.Background(), func(tx *Tx) error { // all steps or none
		for i := v; i < schemaVersion; i++ {
			if _, err := tx.tx.Exec(migrations[i]); err != nil {
				return fmt.Errorf("store: migration to version %d: %w", i+1, err)
			}
		}
		_, err := tx.tx.Exec(fmt.Sprintf("PRAGMA user_version = %d", schemaVersion))
		return err
	})
}

// Tx is a transaction; every method of it sees and changes the same snapshot.
type Tx struct {
	tx   *sql.Tx
	ctx  context.Context
	undo []func() // OnRollback
}

// OnRollback runs fn if the transaction does not commit: what was done on disk with it (a cache file
// renamed) is undone with it (audit 6.159.10 F-14: the only copy left where the database no longer
// pointed). The last given runs first.
func (t *Tx) OnRollback(fn func()) { t.undo = append(t.undo, fn) }

func (t *Tx) rolledBack() {
	for i := len(t.undo) - 1; i >= 0; i-- {
		t.undo[i]()
	}
}

// Update runs fn in a write transaction (BEGIN IMMEDIATE), committed only if fn returns nil.
func (s *Store) Update(ctx context.Context, fn func(*Tx) error) error {
	if s.readOnly {
		return errors.New("store: opened for reading only")
	}
	t, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	tx := &Tx{tx: t, ctx: ctx}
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
	return nil
}

// FaultCommits makes each commit ask f first, failing as f says (nil: none) — for tests only: a commit
// that fails is hard to bring about otherwise.
func (s *Store) FaultCommits(f func() error) {
	if f == nil {
		s.commitFault.Store(nil)
		return
	}
	s.commitFault.Store(&f)
}

// Writes counts the writes committed: what was read while it stayed the same still holds (a folder's
// state — audit 6.159.10 P5-4). Read it before reading what it keeps.
func (s *Store) Writes() int64 { return s.writes.Load() }

// View runs fn in a read-only transaction (a consistent snapshot; writing in it fails).
func (s *Store) View(ctx context.Context, fn func(*Tx) error) error {
	ro := s.ro
	if ro == nil { // (OpenRead: the one connection pool reads)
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

// Get returns an item, or nil when there is none.
func (t *Tx) Get(driveID, id string) (*Item, error) {
	it, err := scanItem(t.tx.QueryRowContext(t.ctx, "SELECT "+itemCols+" FROM items WHERE drive_id = ? AND id = ?", driveID, id))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return it, err
}

// ByInode returns the item with that inode, or nil.
func (t *Tx) ByInode(ino uint64) (*Item, error) {
	it, err := scanItem(t.tx.QueryRowContext(t.ctx, "SELECT "+itemCols+" FROM items WHERE inode = ?", ino))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return it, err
}

// NamedIn returns the items of that name in a folder, deleted here or not.
func (t *Tx) NamedIn(driveID, id, name string) ([]*Item, error) {
	return t.items("WHERE parent_drive = ? AND parent_id = ? AND name = ?", driveID, id, name)
}

// Children lists the items directly under a folder.
func (t *Tx) Children(driveID, id string) ([]*Item, error) {
	return t.items("WHERE parent_drive = ? AND parent_id = ? ORDER BY name", driveID, id)
}

// Child returns the item named name directly under a folder, or nil (deletions made here hidden).
func (t *Tx) Child(driveID, id, name string) (*Item, error) {
	it, err := scanItem(t.tx.QueryRowContext(t.ctx, "SELECT "+itemCols+" FROM items WHERE parent_drive = ? AND parent_id = ? AND name = ? AND local_deleted = 0", driveID, id, name))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return it, err
}

// Link returns the item in the user's drive that shows a shared folder, or nil.
func (t *Tx) Link(remoteDrive, remoteID string) (*Item, error) {
	it, err := scanItem(t.tx.QueryRowContext(t.ctx, "SELECT "+itemCols+" FROM items WHERE remote_drive = ? AND remote_id = ? LIMIT 1", remoteDrive, remoteID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return it, err
}

// NotSeen lists the items of a scope not seen since generation gen began.
func (t *Tx) NotSeen(scope string, gen int64) ([]*Item, error) {
	return t.items("WHERE scope = ? AND gen < ? ORDER BY inode", scope, gen)
}

// InScope lists every item of a scope.
func (t *Tx) InScope(scope string) ([]*Item, error) {
	return t.items("WHERE scope = ? ORDER BY inode", scope)
}

// Put inserts or replaces an item. A new item (Inode 0) gets the next inode number; inodes are never reused.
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

// Delete removes an item and its queued transfers.
func (t *Tx) Delete(driveID, id string) error {
	if _, err := t.tx.ExecContext(t.ctx, "DELETE FROM items WHERE drive_id = ? AND id = ?", driveID, id); err != nil {
		return err
	}
	_, err := t.tx.ExecContext(t.ctx, "DELETE FROM transfers WHERE drive_id = ? AND item_id = ?", driveID, id)
	return err
}

// GetScope returns a scope, or nil.
func (t *Tx) GetScope(key string) (*Scope, error) {
	var s Scope
	err := t.tx.QueryRowContext(t.ctx, "SELECT key, drive_id, item_id, delta_link, cursor, gen, enumerating FROM scopes WHERE key = ?", key).
		Scan(&s.Key, &s.DriveID, &s.ItemID, &s.DeltaLink, &s.Cursor, &s.Gen, &s.Enumerating)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return &s, err
}

// Scopes lists every scope key, "me" first.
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

// PutScope saves a scope.
func (t *Tx) PutScope(s *Scope) error {
	_, err := t.tx.ExecContext(t.ctx, "INSERT OR REPLACE INTO scopes (key, drive_id, item_id, delta_link, cursor, gen, enumerating) VALUES (?,?,?,?,?,?,?)",
		s.Key, s.DriveID, s.ItemID, s.DeltaLink, s.Cursor, s.Gen, s.Enumerating)
	return err
}

// DeleteScope forgets a scope.
func (t *Tx) DeleteScope(key string) error {
	_, err := t.tx.ExecContext(t.ctx, "DELETE FROM scopes WHERE key = ?", key)
	return err
}

// Enqueue queues a transfer; queueing one already queued changes nothing.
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

// Transfers lists the queue of one kind, oldest first.
func (t *Tx) Transfers(kind string) ([]Transfer, error) { return t.transfers("WHERE kind = ?", kind) }

// Queue lists every queued operation, oldest first.
func (t *Tx) Queue() ([]Transfer, error) { return t.transfers("") }

// QueueHead is the first n of the queue (what a list shows: not the whole queue read — P5-6).
func (t *Tx) QueueHead(n int) ([]Transfer, error) { return t.transfersTail("", "LIMIT ?", n) }

// Transfer is one queued operation by its id; nil when it is no longer queued.
func (t *Tx) Transfer(id int64) (*Transfer, error) {
	q, err := t.transfers("WHERE id = ?", id)
	if err != nil || len(q) == 0 {
		return nil, err
	}
	return &q[0], nil
}

// QueueCounts counts the queued operations by kind (the status: no row read one by one).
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

// Failing lists the first limit operations that failed at least once, oldest first.
func (t *Tx) Failing(limit int) ([]Transfer, error) {
	return t.transfersTail("WHERE attempts > 0", "LIMIT ?", limit)
}

// ItemTransfers lists the queued operations of one item.
func (t *Tx) ItemTransfers(driveID, itemID string) ([]Transfer, error) {
	return t.transfers("WHERE drive_id = ? AND item_id = ?", driveID, itemID)
}

// UpdateTransfer saves a transfer's progress (attempts, error, session, next try).
func (t *Tx) UpdateTransfer(tr *Transfer) error {
	_, err := t.tx.ExecContext(t.ctx, "UPDATE transfers SET attempts = ?, last_error = ?, upload_url = ?, offset = ?, src_size = ?, src_mtime = ?, next_try = ? WHERE id = ?",
		tr.Attempts, tr.LastError, tr.UploadURL, tr.Offset, tr.SrcSize, tr.SrcMTime, tr.NextTry, tr.ID)
	return err
}

// Dequeue removes a transfer.
func (t *Tx) Dequeue(driveID, itemID, kind string) error {
	_, err := t.tx.ExecContext(t.ctx, "DELETE FROM transfers WHERE drive_id = ? AND item_id = ? AND kind = ?", driveID, itemID, kind)
	return err
}
