package content

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"sell-onedrive/internal/store"
)

func (e *env) gets() int {
	n := 0
	for _, r := range e.srv.Requests() {
		if r.Method == "GET" && strings.HasSuffix(r.Path, "/content") {
			n++
		}
	}
	return n
}

func (e *env) mine(t *testing.T, how func(*store.Item)) (*store.Item, []byte) {
	t.Helper()
	it := e.item(t)
	data := bytes.Repeat([]byte("m"), int(it.Size))
	if err := os.MkdirAll(filepath.Dir(e.c.Path(it.DriveID, it.ID)), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(e.c.Path(it.DriveID, it.ID), data, 0o600); err != nil {
		t.Fatal(err)
	}
	how(it)
	if err := e.st.Update(ctx, func(tx *store.Tx) error {
		if err := tx.Put(it); err != nil {
			return err
		}
		return e.c.MarkLocal(tx, it)
	}); err != nil {
		t.Fatal(err)
	}
	return it, data
}

func TestTrueCopyNeverDownloaded(t *testing.T) {
	for name, how := range map[string]func(*store.Item){
		"changed here": func(it *store.Item) { it.Dirty = true },
		"orphan":       func(it *store.Item) { it.Orphan = true },
	} {
		e := setup(t, Options{ReadAhead: -1}, 3*bs+5)
		it, data := e.mine(t, how)
		p := make([]byte, len(data))
		if n, err := e.c.ReadAt(ctx, it, p, 0); n != len(data) || (err != nil && n == 0) || !bytes.Equal(p, data) {
			t.Fatalf("%s: read %q %v", name, p[:n], err)
		}
		if err := e.c.Hydrate(ctx, it); err != nil {
			t.Fatalf("%s: hydrate %v", name, err)
		}
		e.c.Wait()
		if got, _ := os.ReadFile(e.c.Path(it.DriveID, it.ID)); !bytes.Equal(got, data) || e.gets() != 0 {
			t.Fatalf("%s: downloaded over (%d GET)", name, e.gets())
		}
		if n, full, _ := e.c.Cached(ctx, it); n != int64(len(data)) || full {
			t.Fatalf("%s: cached %d %v — all here, not the cloud's (unchecked)", name, n, full)
		}
	}
}

func TestMadeHereIsAllHere(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, bs)
	it := &store.Item{DriveID: "0a1b2c3d4e5f6071", ID: store.NewLocalID(), ParentDrive: "0a1b2c3d4e5f6071",
		ParentID: e.item(t).ParentID, Name: "new.txt", Size: 7, Scope: "me"}
	if n, _, _ := e.c.Cached(ctx, it); n != 7 {
		t.Fatalf("cached %d", n)
	}
	var n int64
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { n, _, err = e.c.CachedIn(tx, it); return })
	if n != 7 {
		t.Fatalf("cached in %d", n)
	}
	if err := e.c.Hydrate(ctx, it); err != nil || e.gets() != 0 {
		t.Fatalf("hydrate %v, %d GET", err, e.gets())
	}
}

func TestStaleCallerNeverDropsTheTrueCopy(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 3*bs+5)
	stale := *e.item(t)
	_, data := e.mine(t, func(it *store.Item) { it.Dirty = true })
	stale.CTag, stale.QuickXor = "newer", ""
	p := make([]byte, 8)
	if _, err := e.c.ReadAt(ctx, &stale, p, 0); err == nil {
		t.Fatal("read the cloud's bytes over the change")
	}
	if got, _ := os.ReadFile(e.c.Path(stale.DriveID, stale.ID)); !bytes.Equal(got, data) {
		t.Fatal("the change here was dropped")
	}
}

func TestVerifyAfterChangeHereKeepsTheFile(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 3*bs+5)
	e.read(t, 0, 1000)
	e.c.Wait()
	stale := *e.item(t)
	_, data := e.mine(t, func(it *store.Item) { it.Dirty = true })
	if err := e.c.verify(&stale); err != nil {
		t.Fatal(err)
	}
	if got, _ := os.ReadFile(e.c.Path(stale.DriveID, stale.ID)); !bytes.Equal(got, data) {
		t.Fatal("the change here was dropped as a corrupt download")
	}
	var rec *store.CacheFile
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { rec, err = tx.GetCache(stale.DriveID, stale.ID); return })
	if rec == nil || rec.Verified {
		t.Fatalf("%+v: the record of the change stays, unchecked", rec)
	}
}

func TestFreeKeepsTheTrueCopy(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, bs)
	it, data := e.mine(t, func(it *store.Item) { it.Orphan = true })
	if err := e.c.Free(ctx, it); err == nil {
		t.Fatal("freed")
	}
	if got, _ := os.ReadFile(e.c.Path(it.DriveID, it.ID)); !bytes.Equal(got, data) {
		t.Fatal("the only copy was dropped")
	}
}

func TestGrownChangeReadWhole(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, bs)
	it, data := e.mine(t, func(it *store.Item) { it.Dirty = true })
	data = append(data, []byte("+more")...)
	_ = os.WriteFile(e.c.Path(it.DriveID, it.ID), data, 0o600)
	it.Size = int64(len(data))
	_ = e.st.Update(ctx, func(tx *store.Tx) error { return tx.Put(it) })
	p := make([]byte, len(data))
	if n, _ := e.c.ReadAt(ctx, it, p, 0); n != len(data) || !bytes.Equal(p, data) {
		t.Fatalf("read %d of %d", n, len(data))
	}
}
