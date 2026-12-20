package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

var ctx = context.Background()

func open(t *testing.T) (*Store, string) {
	t.Helper()
	p := filepath.Join(t.TempDir(), "state", "onedrive.db")
	s, err := Open(p)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	return s, p
}

func TestOpenPermissionsAndReopen(t *testing.T) {
	s, p := open(t)
	mt := time.Date(2026, 2, 3, 4, 5, 6, 7, time.UTC)
	err := s.Update(ctx, func(tx *Tx) error {
		return tx.Put(&Item{DriveID: "d", ID: "d!1", Name: "a.txt", Size: 3, MTime: mt, Scope: "me", Pinned: true})
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range []string{p, p + "-wal"} {
		if fi, err := os.Stat(f); err != nil || fi.Mode().Perm() != 0o600 {
			t.Fatalf("%s: %v %v, want 0600", f, fi, err)
		}
	}
	if fi, _ := os.Stat(filepath.Dir(p)); fi.Mode().Perm() != 0o700 {
		t.Fatalf("dir %v", fi.Mode())
	}
	s.Close()
	s2, err := Open(p)
	if err != nil {
		t.Fatal(err)
	}
	defer s2.Close()
	_ = s2.Update(ctx, func(tx *Tx) error {
		it, err := tx.Get("d", "d!1")
		if err != nil || it == nil || it.Name != "a.txt" || !it.MTime.Equal(mt) || !it.Pinned || it.Content != Online || it.Inode != 2 {
			t.Fatalf("after reopen: %+v %v", it, err)
		}
		return nil
	})
}

func TestInodesStableNeverReused(t *testing.T) {
	s, _ := open(t)
	var inos []uint64
	_ = s.Update(ctx, func(tx *Tx) error {
		for _, id := range []string{"a", "b", "c"} {
			it := &Item{DriveID: "d", ID: id, Name: id, Scope: "me"}
			if err := tx.Put(it); err != nil {
				t.Fatal(err)
			}
			inos = append(inos, it.Inode)
		}
		root := &Item{DriveID: "d", ID: "root", Name: "root", Dir: true, Scope: "me", Inode: RootInode}
		if err := tx.Put(root); err != nil {
			t.Fatal(err)
		}
		// an update keeps the inode
		b, _ := tx.Get("d", "b")
		b.Name = "b2"
		if err := tx.Put(b); err != nil {
			t.Fatal(err)
		}
		if again, _ := tx.ByInode(inos[1]); again == nil || again.Name != "b2" {
			t.Fatalf("ByInode after rename: %+v", again)
		}
		if err := tx.Delete("d", "c"); err != nil {
			t.Fatal(err)
		}
		n := &Item{DriveID: "d", ID: "n", Name: "n", Scope: "me"}
		_ = tx.Put(n)
		if n.Inode == inos[2] || n.Inode <= inos[2] {
			t.Fatalf("new inode %d reuses / precedes a deleted one (%v)", n.Inode, inos)
		}
		if r, _ := tx.ByInode(RootInode); r == nil || r.ID != "root" {
			t.Fatal("root inode")
		}
		return nil
	})
	if inos[0] != 2 || inos[1] != 3 || inos[2] != 4 {
		t.Fatalf("inodes %v, want 2 3 4 (1 is the root)", inos)
	}
}

func TestRollbackOnError(t *testing.T) {
	s, _ := open(t)
	boom := errors.New("boom")
	err := s.Update(ctx, func(tx *Tx) error {
		_ = tx.Put(&Item{DriveID: "d", ID: "x", Name: "x", Scope: "me"})
		_ = tx.PutScope(&Scope{Key: "me", DeltaLink: "link-2"})
		return boom
	})
	if !errors.Is(err, boom) {
		t.Fatal(err)
	}
	_ = s.Update(ctx, func(tx *Tx) error {
		if it, _ := tx.Get("d", "x"); it != nil {
			t.Fatal("item of a failed transaction kept")
		}
		if sc, _ := tx.GetScope("me"); sc != nil {
			t.Fatal("delta link of a failed transaction kept")
		}
		return nil
	})
}

func TestChildrenScopesNotSeen(t *testing.T) {
	s, _ := open(t)
	_ = s.Update(ctx, func(tx *Tx) error {
		_ = tx.Put(&Item{DriveID: "d", ID: "p", Name: "p", Dir: true, Scope: "me", Gen: 2})
		_ = tx.Put(&Item{DriveID: "d", ID: "b", ParentDrive: "d", ParentID: "p", Name: "b", Scope: "me", Gen: 1})
		_ = tx.Put(&Item{DriveID: "d", ID: "a", ParentDrive: "d", ParentID: "p", Name: "a", Scope: "me", Gen: 2})
		_ = tx.Put(&Item{DriveID: "e", ID: "s", Name: "s", Scope: "shared:e!s", Gen: 0})
		kids, _ := tx.Children("d", "p")
		if len(kids) != 2 || kids[0].Name != "a" {
			t.Fatalf("children %v", kids)
		}
		old, _ := tx.NotSeen("me", 2)
		if len(old) != 1 || old[0].ID != "b" {
			t.Fatalf("not seen %v", old)
		}
		_ = tx.PutScope(&Scope{Key: "shared:e!s", DriveID: "e", ItemID: "e!s"})
		_ = tx.PutScope(&Scope{Key: "me", Gen: 3, Enumerating: true, Cursor: "c"})
		keys, _ := tx.Scopes()
		if len(keys) != 2 || keys[0] != "me" {
			t.Fatalf("scopes %v", keys)
		}
		sc, _ := tx.GetScope("me")
		if sc.Gen != 3 || !sc.Enumerating || sc.Cursor != "c" {
			t.Fatalf("%+v", sc)
		}
		_ = tx.DeleteScope("shared:e!s")
		if sc, _ := tx.GetScope("shared:e!s"); sc != nil {
			t.Fatal("scope not deleted")
		}
		return nil
	})
}

func TestTransfers(t *testing.T) {
	s, _ := open(t)
	_ = s.Update(ctx, func(tx *Tx) error {
		_ = tx.Put(&Item{DriveID: "d", ID: "a", Name: "a", Scope: "me"})
		_ = tx.Enqueue("d", "a", "download")
		_ = tx.Enqueue("d", "a", "download")
		_ = tx.Enqueue("d", "b", "download")
		_ = tx.Enqueue("d", "a", "upload")
		dl, _ := tx.Transfers("download")
		if len(dl) != 2 || dl[0].ItemID != "a" {
			t.Fatalf("downloads %+v", dl)
		}
		_ = tx.Dequeue("d", "b", "download")
		_ = tx.Delete("d", "a") // deleting the item drops its transfers
		dl, _ = tx.Transfers("download")
		up, _ := tx.Transfers("upload")
		if len(dl) != 0 || len(up) != 0 {
			t.Fatalf("left %v %v", dl, up)
		}
		return nil
	})
}

func TestNewerDatabaseRefused(t *testing.T) {
	s, p := open(t)
	if _, err := s.db.Exec("PRAGMA user_version = 99"); err != nil {
		t.Fatal(err)
	}
	s.Close()
	if _, err := Open(p); err == nil {
		t.Fatal("a database from a newer daemon must not be opened (and downgraded)")
	}
}

func TestMigratesV1AndCacheRecords(t *testing.T) {
	s, p := open(t)
	// back to a version 1 database (as 6.159.3 left it), with an item in it
	if err := s.Update(ctx, func(tx *Tx) error { return tx.Put(&Item{DriveID: "d", ID: "f", Name: "f", Scope: "me", Size: 5 << 20}) }); err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.Exec(`DROP TABLE bin; DROP TABLE cache_files; DROP INDEX items_parent_name; DROP INDEX items_remote;
		CREATE INDEX items_parent ON items (parent_drive, parent_id);
		ALTER TABLE items DROP COLUMN local_deleted; ALTER TABLE items DROP COLUMN local_meta;
		ALTER TABLE items DROP COLUMN read_only;
		ALTER TABLE transfers DROP COLUMN upload_url; ALTER TABLE transfers DROP COLUMN offset;
		ALTER TABLE transfers DROP COLUMN src_size; ALTER TABLE transfers DROP COLUMN src_mtime;
		ALTER TABLE transfers DROP COLUMN next_try; PRAGMA user_version = 1`); err != nil {
		t.Fatal(err)
	}
	s.Close()
	s2, err := Open(p)
	if err != nil {
		t.Fatal(err)
	}
	defer s2.Close()
	var v int
	_ = s2.db.QueryRow("PRAGMA user_version").Scan(&v)
	if v != schemaVersion || v != 8 {
		t.Fatalf("version %d", v)
	}
	_ = s2.Update(ctx, func(tx *Tx) error {
		if it, _ := tx.Get("d", "f"); it == nil {
			t.Fatal("migration lost the items")
		}
		var plan string
		_ = tx.tx.QueryRow("EXPLAIN QUERY PLAN SELECT id FROM items WHERE parent_drive = 'd' AND parent_id = 'p' AND name = 'n'").Scan(new(int), new(int), new(int), &plan)
		if !strings.Contains(plan, "items_parent_name") || !strings.Contains(plan, "name=?") {
			t.Fatalf("a lookup by name must use the (parent, name) index: %q", plan)
		}
		if c, _ := tx.GetCache("d", "f"); c != nil {
			t.Fatal("no cache record yet")
		}
		c := &CacheFile{DriveID: "d", ID: "f", CTag: "c1", Size: 5 << 20}
		c.Set(0)
		c.Set(4)
		c.Set(4)
		if err := tx.PutCache(c); err != nil {
			t.Fatal(err)
		}
		got, _ := tx.GetCache("d", "f")
		if got == nil || !got.Has(0) || got.Has(1) || !got.Has(4) || got.Has(99) || got.Count() != 2 || got.CTag != "c1" {
			t.Fatalf("%+v", got)
		}
		_ = tx.DeleteCache("d", "f")
		if c, _ := tx.GetCache("d", "f"); c != nil {
			t.Fatal("not deleted")
		}
		return nil
	})
}

// audit 6.159.10 P5-1: 8 reading connections × 16 MB of page cache each — part of the daemon's 694 MB.
func TestReadCacheSmall(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	var kb int
	if err := s.ro.QueryRow("PRAGMA cache_size").Scan(&kb); err != nil {
		t.Fatal(err)
	}
	if kb < -4000 {
		t.Fatalf("cache_size %d (KiB, negative)", kb)
	}
}

// audit 6.159.10 F-29: "status" opened the database as the daemon does — migrating it under the daemon of
// the version before, still running after an upgrade. OpenRead reads only, and never migrates.
func TestOpenReadNeverMigrates(t *testing.T) {
	path := filepath.Join(t.TempDir(), "db")
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	for _, m := range migrations[:schemaVersion-1] {
		if _, err := db.Exec(m); err != nil {
			t.Fatal(err)
		}
	}
	_, _ = db.Exec(fmt.Sprintf("PRAGMA user_version = %d", schemaVersion-1))
	db.Close()
	if _, err := OpenRead(path); err == nil {
		t.Fatal("an older database read as this version's")
	}
	db, _ = sql.Open("sqlite", path)
	defer db.Close()
	var v int
	_ = db.QueryRow("PRAGMA user_version").Scan(&v)
	if v != schemaVersion-1 {
		t.Fatalf("migrated to %d", v)
	}
	s, err := Open(path) // (the daemon's own: migrates)
	if err != nil {
		t.Fatal(err)
	}
	s.Close()
	r, err := OpenRead(path)
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()
	if err := r.Update(context.Background(), func(*Tx) error { return nil }); err == nil {
		t.Fatal("writable")
	}
}

// audit 6.159.10 F-14: a cache file renamed inside a transaction stayed renamed when the commit failed —
// the only copy of a file where the database no longer pointed. What is done on disk in a transaction is
// undone with it.
func TestOnRollbackUndoesWhenCommitFails(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	undone := 0
	if err := s.Update(context.Background(), func(tx *Tx) error {
		tx.OnRollback(func() { undone++ })
		return errors.New("refused")
	}); err == nil || undone != 1 {
		t.Fatalf("fn failed: %v, undone %d", err, undone)
	}
	s.FaultCommits(func() error { return errors.New("disk full") })
	if err := s.Update(context.Background(), func(tx *Tx) error {
		tx.OnRollback(func() { undone++ })
		return nil
	}); err == nil || undone != 2 {
		t.Fatalf("commit failed: %v, undone %d", err, undone)
	}
	s.FaultCommits(nil)
	if err := s.Update(context.Background(), func(tx *Tx) error {
		tx.OnRollback(func() { undone++ })
		return nil
	}); err != nil || undone != 2 {
		t.Fatalf("committed: %v, undone %d", err, undone)
	}
}

// 6.159.13: the errors kept before NetError hid the URL's query still carried the download / upload token
// (tempauth=…) — shown by status and Settings until the item finally went through. Migrating takes it out.
func TestMigrationHidesTokensInOldErrors(t *testing.T) {
	s, p := open(t)
	const tok = `content: not on this machine and offline: network: Get "https://my.example.com/personal/x/_layouts/15/download.aspx?UniqueId=51f0&tempauth=v1e.SECRET.SIG&ApiVersion=2.0": http2: timeout awaiting response headers`
	const noQuote = `network: Put https://up.example.com/up?tempauth=SECRET2`
	if _, err := s.db.Exec(`INSERT INTO transfers (drive_id, item_id, kind, attempts, last_error, created) VALUES
		('d', 'a', 'download', 2, ?, 1), ('d', 'b', 'upload', 1, ?, 1), ('d', 'c', 'download', 1, 'plain error?', 1);
		ALTER TABLE items DROP COLUMN read_only;
		PRAGMA user_version = 6`, tok, noQuote); err != nil {
		t.Fatal(err)
	}
	s.Close()
	s2, err := Open(p)
	if err != nil {
		t.Fatal(err)
	}
	defer s2.Close()
	got := map[string]string{}
	rows, err := s2.db.Query("SELECT item_id, last_error FROM transfers")
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var id, e string
		_ = rows.Scan(&id, &e)
		got[id] = e
	}
	rows.Close()
	if strings.Contains(got["a"], "SECRET") || got["a"] != `content: not on this machine and offline: network: Get "https://my.example.com/personal/x/_layouts/15/download.aspx": http2: timeout awaiting response headers` {
		t.Fatalf("a: %q", got["a"])
	}
	if got["b"] != "network: Put https://up.example.com/up" {
		t.Fatalf("b: %q", got["b"])
	}
	if got["c"] != "plain error?" {
		t.Fatalf("an error with no token is left as it is: %q", got["c"])
	}
}
