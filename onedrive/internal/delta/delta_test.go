package delta

import (
	"context"
	"errors"
	"net/http"
	"path/filepath"
	"sort"
	"strings"
	"testing"

	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/graphtest"
	"sell-onedrive/internal/store"
)

var ctx = context.Background()

const meID = "0A1B2C3D4E5F6071" // the fake writes it as "A1B2C3D4E5F6071" (15, upper case)

type env struct {
	srv *graphtest.Server
	me  *graphtest.Drive
	st  *store.Store
	y   *Syncer
}

func setup(t *testing.T) *env {
	t.Helper()
	srv := graphtest.New(t)
	me := srv.NewDrive(meID)
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	g := graph.New(graph.Options{BaseURL: srv.GraphURL(), HTTPClient: srv.Client()})
	return &env{srv: srv, me: me, st: st, y: &Syncer{G: g, S: st}}
}

func (e *env) sync(t *testing.T) Stats {
	t.Helper()
	s, err := e.y.Sync(ctx)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func norm(id string) string { return graph.NormalizeItemID(id) }

var meNorm = graph.NormalizeDriveID(meID)

func (e *env) item(t *testing.T, drive, id string) *store.Item {
	t.Helper()
	var it *store.Item
	_ = e.st.Update(ctx, func(tx *store.Tx) (err error) { it, err = tx.Get(drive, norm(id)); return })
	return it
}

// paths lists every item as a path from its scope's root, with the flags that matter.
func (e *env) paths(t *testing.T) []string {
	t.Helper()
	var out []string
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		var walk func(drive, id, prefix string)
		walk = func(drive, id, prefix string) {
			kids, _ := tx.Children(drive, id)
			for _, k := range kids {
				p := prefix + "/" + k.Name
				flags := ""
				if k.Orphan {
					flags += " orphan"
				}
				if k.Conflict {
					flags += " conflict"
				}
				if k.Pinned {
					flags += " pinned"
				}
				out = append(out, p+flags)
				walk(k.DriveID, k.ID, p)
				if k.RemoteID != "" {
					walk(k.RemoteDrive, k.RemoteID, p)
				}
			}
		}
		walk(meNorm, norm(e.me.RootID), "")
		return nil
	})
	sort.Strings(out)
	return out
}

func eq(t *testing.T, got []string, want ...string) {
	t.Helper()
	sort.Strings(want)
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Fatalf("got\n  %s\nwant\n  %s", strings.Join(got, "\n  "), strings.Join(want, "\n  "))
	}
}

func TestFirstSyncPagesAndNormalisedIDs(t *testing.T) {
	e := setup(t)
	docs := e.me.AddFolder(e.me.RootID, "Docs")
	e.me.AddFile(docs, "a.txt", "aaa")
	e.me.AddFile(docs, "b.txt", "bb")
	e.me.AddFile(e.me.RootID, "top.txt", "t")
	st := e.sync(t)
	if st.Pages != 2 || st.Added != 5 { // root + 4, three per page
		t.Fatalf("%+v", st)
	}
	eq(t, e.paths(t), "/Docs", "/Docs/a.txt", "/Docs/b.txt", "/top.txt")
	root := e.item(t, meNorm, e.me.RootID)
	if root == nil || root.Inode != store.RootInode || root.ParentID != "" || !root.Dir {
		t.Fatalf("root %+v", root)
	}
	a := e.item(t, meNorm, docs)
	if a == nil || a.DriveID != "0a1b2c3d4e5f6071" || !strings.HasPrefix(a.ID, "0a1b2c3d4e5f6071!") {
		t.Fatalf("IDs not normalised (lower case, 16 digits): %+v", a)
	}
	f := e.item(t, meNorm, e.me.AddFile(docs, "c.txt", "")) // not synced yet
	if f != nil {
		t.Fatal("item before sync")
	}
	// the next sync is incremental: one page with the one change
	st = e.sync(t)
	if st.Added != 1 || st.Pages != 1 || st.Updated != 0 {
		t.Fatalf("incremental %+v", st)
	}
	if n := e.srv.Count("GET /v1.0/me/drive/root/delta"); n != 3 {
		t.Fatalf("%d delta requests", n)
	}
}

func TestRenameMoveWriteKeepInode(t *testing.T) {
	e := setup(t)
	a := e.me.AddFolder(e.me.RootID, "A")
	b := e.me.AddFolder(e.me.RootID, "B")
	f := e.me.AddFile(a, "f.txt", "one")
	e.sync(t)
	ino := e.item(t, meNorm, f).Inode
	_ = e.st.Update(ctx, func(tx *store.Tx) error { // the copy is here
		it, _ := tx.Get(meNorm, norm(f))
		it.Content = store.Available
		return tx.Put(it)
	})
	e.me.Rename(f, "g.txt")
	e.me.Move(f, b)
	e.sync(t)
	it := e.item(t, meNorm, f)
	if it.Inode != ino || it.Name != "g.txt" || it.ParentID != norm(b) || it.Content != store.Available {
		t.Fatalf("rename + move must keep the inode and the local copy: %+v", it)
	}
	e.me.Write(f, "two")
	e.sync(t)
	if it := e.item(t, meNorm, f); it.Content != store.Online || it.Size != 3 || it.Inode != ino {
		t.Fatalf("new content in the cloud: the copy here is stale: %+v", it)
	}
}

func TestDeletedFolderTakesChildren(t *testing.T) {
	e := setup(t)
	d := e.me.AddFolder(e.me.RootID, "D")
	sub := e.me.AddFolder(d, "sub")
	e.me.AddFile(sub, "x", "x")
	e.me.AddFile(e.me.RootID, "keep", "k")
	e.sync(t)
	_ = e.st.Update(ctx, func(tx *store.Tx) error { return tx.Enqueue(meNorm, norm(sub), "download") })
	e.me.Delete(d) // Personal: only "D" is reported deleted
	st := e.sync(t)
	if st.Deleted != 3 {
		t.Fatalf("%+v: the folder and everything under it", st)
	}
	eq(t, e.paths(t), "/keep")
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		// deleted elsewhere: listed as recently deleted too (the folder, to bring back from the bin)
		if bin, _ := tx.Bin(10); len(bin) != 1 || bin[0].Path != "D" || !bin[0].Dir {
			t.Fatalf("bin %+v", bin)
		}
		if q, _ := tx.Transfers("download"); len(q) != 0 {
			t.Fatalf("transfers of deleted items left: %v", q)
		}
		return nil
	})
}

func dirty(t *testing.T, e *env, id string) {
	t.Helper()
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		it, _ := tx.Get(meNorm, norm(id))
		it.Dirty, it.Content = true, store.Available
		return tx.Put(it)
	})
}

func TestDeletedInCloudChangedHereIsKept(t *testing.T) {
	e := setup(t)
	d := e.me.AddFolder(e.me.RootID, "D")
	sub := e.me.AddFolder(d, "sub")
	f := e.me.AddFile(sub, "work.txt", "v1")
	e.me.AddFile(d, "clean.txt", "c")
	e.sync(t)
	dirty(t, e, f)
	e.me.Delete(d)
	st := e.sync(t)
	if st.Kept != 3 || st.Deleted != 1 {
		t.Fatalf("%+v: work.txt and the folders leading to it kept, clean.txt deleted", st)
	}
	eq(t, e.paths(t), "/D orphan", "/D/sub orphan", "/D/sub/work.txt orphan")
	if it := e.item(t, meNorm, f); !it.Dirty || it.Content != store.Available {
		t.Fatalf("the local change is untouched: %+v", it)
	}
}

func TestChangedBothPlacesIsConflictNotOverwrite(t *testing.T) {
	e := setup(t)
	f := e.me.AddFile(e.me.RootID, "f.txt", "v1")
	e.sync(t)
	base := e.item(t, meNorm, f)
	dirty(t, e, f)
	e.me.Write(f, "cloud version, longer")
	st := e.sync(t)
	it := e.item(t, meNorm, f)
	if st.Conflicts != 1 || !it.Conflict || !it.Dirty || it.Content != store.Available {
		t.Fatalf("%+v %+v", st, it)
	}
	if it.CTag != base.CTag || it.ETag != base.ETag || it.Size != base.Size {
		t.Fatal("the base version of the local change must be kept (for the conflict copy)")
	}
	// a rename alone (cTag unchanged) of a file changed here is not a conflict
	g := e.me.AddFile(e.me.RootID, "g.txt", "v1")
	e.sync(t)
	dirty(t, e, g)
	e.me.Rename(g, "h.txt")
	if st := e.sync(t); st.Conflicts != 0 {
		t.Fatalf("rename counted as a conflict: %+v", st)
	}
	if it := e.item(t, meNorm, g); it.Name != "h.txt" || it.Conflict || !it.Dirty {
		t.Fatalf("%+v", it)
	}
}

func TestGoneIsResyncNotDeleteAll(t *testing.T) {
	e := setup(t)
	keep := e.me.AddFile(e.me.RootID, "keep.txt", "k")
	gone := e.me.AddFile(e.me.RootID, "gone.txt", "g")
	work := e.me.AddFile(e.me.RootID, "work.txt", "w")
	e.sync(t)
	ino := e.item(t, meNorm, keep).Inode
	dirty(t, e, work)
	e.me.ExpireTokens()
	e.me.Delete(gone)
	e.me.Delete(work)
	e.me.AddFile(e.me.RootID, "new.txt", "n")
	st := e.sync(t)
	if st.Resyncs != 1 {
		t.Fatalf("%+v", st)
	}
	eq(t, e.paths(t), "/keep.txt", "/new.txt", "/work.txt orphan")
	if e.item(t, meNorm, keep).Inode != ino {
		t.Fatal("a resync must keep the inodes of items still there")
	}
}

func TestResumesAfterInterruptedEnumeration(t *testing.T) {
	e := setup(t)
	for _, n := range []string{"1", "2", "3", "4", "5", "6", "7"} {
		e.me.AddFile(e.me.RootID, n, n)
	}
	// the network goes after the first page: the first page and its nextLink stay
	y := e.y
	y.G = graph.New(graph.Options{BaseURL: e.srv.GraphURL(), NetRetries: -1,
		HTTPClient: &http.Client{Transport: &failAfter{n: 1, rt: e.srv.Client().Transport}}})
	if _, err := y.Sync(ctx); !graph.IsOffline(err) {
		t.Fatalf("want the second page to fail offline: %v", err)
	}
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		sc, _ := tx.GetScope(MeScope)
		if sc.Cursor == "" || !sc.Enumerating || sc.DeltaLink != "" {
			t.Fatalf("progress not saved: %+v", sc)
		}
		return nil
	})
	if n := len(e.paths(t)); n != 2 { // root + 2 files on the first page (root is not listed)
		t.Fatalf("%d items after the first page", n)
	}
	y.G = graph.New(graph.Options{BaseURL: e.srv.GraphURL(), HTTPClient: e.srv.Client()})
	before := e.srv.Count("GET /v1.0/me/drive/root/delta")
	st := e.sync(t)
	if st.Pages != 2 || e.srv.Count("GET /v1.0/me/drive/root/delta")-before != 2 {
		t.Fatalf("resumed from the saved nextLink, not from the start: %+v", st)
	}
	if len(e.paths(t)) != 7 {
		t.Fatalf("%v", e.paths(t))
	}
}

func TestSkipsNotebooksAndMalware(t *testing.T) {
	e := setup(t)
	e.me.AddNotebook(e.me.RootID, "Notes")
	e.me.AddFile(e.me.RootID, "Section.one", "x")
	bad := e.me.AddFile(e.me.RootID, "bad.exe", "x")
	e.me.AddFile(e.me.RootID, "ok.txt", "x")
	st := e.sync(t)
	if st.Skipped != 2 {
		t.Fatalf("%+v", st)
	}
	eq(t, e.paths(t), "/bad.exe", "/ok.txt")
	e.me.MarkMalware(bad)
	e.sync(t)
	eq(t, e.paths(t), "/ok.txt")
}

func TestSharedFolder(t *testing.T) {
	e := setup(t)
	other := e.srv.NewDrive("00ffee0011223344")
	shared := other.AddFolder(other.RootID, "Holiday")
	other.AddFile(shared, "p1.jpg", "jpg")
	other.AddFile(other.RootID, "private.txt", "not shared")
	link := e.me.AddShared(e.me.RootID, "Holiday", other, shared)
	st := e.sync(t)
	eq(t, e.paths(t), "/Holiday", "/Holiday/p1.jpg")
	if st.Added != 4 { // me root, link; shared folder, p1
		t.Fatalf("%+v", st)
	}
	var prefer string
	for _, r := range e.srv.Requests() {
		if strings.Contains(r.Path, "/drives/") {
			prefer = r.Path
		}
	}
	if !strings.HasSuffix(prefer, "/delta") {
		t.Fatalf("no delta on the shared folder: %v", e.srv.Requests())
	}
	other.AddFile(shared, "p2.jpg", "jpg")
	e.sync(t)
	eq(t, e.paths(t), "/Holiday", "/Holiday/p1.jpg", "/Holiday/p2.jpg")
	// removing the link from "my files" drops the whole shared scope
	e.me.Delete(link)
	e.sync(t)
	eq(t, e.paths(t))
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		keys, _ := tx.Scopes()
		left, _ := tx.InScope(SharedScope(norm(shared)))
		if len(keys) != 1 || len(left) != 0 {
			t.Fatalf("scopes %v, items left %v", keys, left)
		}
		return nil
	})
}

type failAfter struct {
	n  int
	rt http.RoundTripper
}

func (f *failAfter) RoundTrip(r *http.Request) (*http.Response, error) {
	if f.n <= 0 {
		return nil, errors.New("dial tcp: connect: network is unreachable")
	}
	f.n--
	return f.rt.RoundTrip(r)
}

func TestPinnedFolderPinsNewItems(t *testing.T) {
	e := setup(t)
	d := e.me.AddFolder(e.me.RootID, "Keep")
	e.sync(t)
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		it, _ := tx.Get(meNorm, norm(d))
		it.Pinned = true
		return tx.Put(it)
	})
	f := e.me.AddFile(d, "new.txt", "n")
	e.sync(t)
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		q, _ := tx.Transfers("download")
		if len(q) != 1 || q[0].ItemID != norm(f) {
			t.Fatalf("a new file in a pinned folder is pinned and queued for download: %v", q)
		}
		return nil
	})
	eq(t, e.paths(t), "/Keep pinned", "/Keep/new.txt pinned")
	e.me.Write(f, "changed")
	_ = e.st.Update(ctx, func(tx *store.Tx) error { return tx.Dequeue(meNorm, norm(f), "download") })
	e.sync(t)
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		if q, _ := tx.Transfers("download"); len(q) != 1 {
			t.Fatal("new content of a pinned file is downloaded again")
		}
		return nil
	})
}

func TestLocalChangesSurviveDelta(t *testing.T) {
	e := setup(t)
	a := e.me.AddFile(e.me.RootID, "a.txt", "a")
	b := e.me.AddFile(e.me.RootID, "b.txt", "b")
	e.sync(t)
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		ai, _ := tx.Get(meNorm, norm(a)) // renamed here, not sent yet
		ai.Name, ai.LocalMeta = "renamed-here.txt", true
		_ = tx.Put(ai)
		bi, _ := tx.Get(meNorm, norm(b)) // deleted here, not sent yet
		bi.LocalDeleted = true
		_ = tx.Put(bi)
		root, _ := tx.Get(meNorm, norm(e.me.RootID)) // made here, never uploaded
		return tx.Put(&store.Item{DriveID: meNorm, ID: store.NewLocalID(), ParentDrive: meNorm, ParentID: root.ID,
			Name: "new-here.txt", Scope: MeScope, Dirty: true})
	})
	e.me.Rename(a, "renamed-there.txt")
	e.me.Write(b, "changed there")
	e.me.ExpireTokens() // and a full enumeration with its sweep
	e.sync(t)
	eq(t, e.paths(t), "/b.txt", "/new-here.txt", "/renamed-here.txt")
	_ = e.st.View(ctx, func(tx *store.Tx) error {
		vis, _ := tx.VisibleChildren(meNorm, norm(e.me.RootID))
		var names []string
		for _, v := range vis {
			names = append(names, v.Name)
		}
		if strings.Join(names, ",") != "new-here.txt,renamed-here.txt" {
			t.Fatalf("visible: %v (a deletion made here stays hidden)", names)
		}
		return nil
	})
}

// A version restored on OneDrive: new content, same size, and a cTag that did not change ("…},0" both
// times, seen on the real drive) — only the hash tells. The copy here was kept, stale.
func TestContentChangedByHashFirst(t *testing.T) {
	cur := &store.Item{CTag: `"c:{A},0"`, QuickXor: "old=", Size: 6}
	next := &store.Item{CTag: `"c:{A},0"`, QuickXor: "new=", Size: 6}
	if !contentChanged(cur, next) {
		t.Fatal("hash differs: changed")
	}
	if contentChanged(&store.Item{CTag: "a", QuickXor: "h"}, &store.Item{CTag: "b", QuickXor: "h"}) {
		t.Fatal("same hash: same content")
	}
	if !contentChanged(&store.Item{CTag: "a"}, &store.Item{CTag: "b"}) {
		t.Fatal("no hash: the cTag tells")
	}
}
