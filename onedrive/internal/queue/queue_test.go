package queue

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"sell-onedrive/internal/content"
	"sell-onedrive/internal/delta"
	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/graphtest"
	"sell-onedrive/internal/store"
)

var ctx = context.Background()

const me = "0a1b2c3d4e5f6071"

const unit = 320 << 10 // Graph's ChunkUnit

type env struct {
	srv  *graphtest.Server
	d    *graphtest.Drive
	st   *store.Store
	c    *content.Cache
	y    *delta.Syncer
	r    *Runner
	open map[uint64]bool
	day  time.Time
}

func setup(t *testing.T) *env {
	t.Helper()
	srv := graphtest.New(t)
	d := srv.NewDrive("0A1B2C3D4E5F6071")
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	g := graph.New(graph.Options{BaseURL: srv.GraphURL(), NetRetries: -1, MaxRetries: 1, BaseDelay: time.Millisecond})
	c, err := content.New(filepath.Join(t.TempDir(), "cache"), st, g, content.Options{BlockSize: 4096, ReadAhead: -1})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(c.Close)
	e := &env{srv: srv, d: d, st: st, c: c, y: &delta.Syncer{G: g, S: st}, open: map[uint64]bool{},
		day: time.Date(2026, 12, 19, 8, 0, 0, 0, time.UTC)}
	e.r = &Runner{G: g, S: st, C: c, Host: "testhost", ChunkSize: unit,
		Writing: func(ino uint64) bool { return e.open[ino] }, now: func() time.Time { return e.day }}
	return e
}

func (e *env) sync(t *testing.T) {
	t.Helper()
	if _, err := e.y.Sync(ctx); err != nil {
		t.Fatal(err)
	}
}

func (e *env) run(t *testing.T) Stats {
	t.Helper()
	s, err := e.r.Run(ctx)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func (e *env) get(t *testing.T, id string) *store.Item {
	t.Helper()
	var it *store.Item
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { it, err = tx.Get(me, id); return })
	return it
}

func (e *env) byInode(t *testing.T, ino uint64) *store.Item {
	t.Helper()
	var it *store.Item
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { it, err = tx.ByInode(ino); return })
	return it
}

// what the file system does for a change made here (fusefs/write.go), without a mount
func (e *env) write(t *testing.T, it *store.Item, data string) {
	t.Helper()
	p := e.c.Path(it.DriveID, it.ID)
	_ = os.MkdirAll(filepath.Dir(p), 0o700)
	if err := os.WriteFile(p, []byte(data), 0o600); err != nil {
		t.Fatal(err)
	}
	it.Size, it.MTime, it.Dirty, it.Content = int64(len(data)), time.Date(2025, 5, 6, 7, 8, 9, 0, time.UTC), true, store.Available
	if err := e.st.Update(ctx, func(tx *store.Tx) error {
		if err := tx.Put(it); err != nil {
			return err
		}
		if err := e.c.MarkLocal(tx, it); err != nil {
			return err
		}
		return tx.Enqueue(it.DriveID, it.ID, store.KindUpload)
	}); err != nil {
		t.Fatal(err)
	}
}

func (e *env) newFile(t *testing.T, parentID, name, data string) *store.Item {
	t.Helper()
	it := &store.Item{DriveID: me, ID: store.NewLocalID(), ParentDrive: me, ParentID: parentID, Name: name, Scope: "me"}
	e.write(t, it, data)
	return it
}

func (e *env) mkdir(t *testing.T, parentID, name string) *store.Item {
	t.Helper()
	it := &store.Item{DriveID: me, ID: store.NewLocalID(), ParentDrive: me, ParentID: parentID, Name: name, Dir: true, Scope: "me"}
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		_ = tx.Put(it)
		return tx.Enqueue(me, it.ID, store.KindMkdir)
	})
	return it
}

func n(id string) string { return graph.NormalizeItemID(id) }

func TestNewFileUploadedAndRekeyed(t *testing.T) {
	e := setup(t)
	e.sync(t)
	root := n(e.d.RootID)
	it := e.newFile(t, root, "hello.txt", "made here")
	st := e.run(t)
	if st.Uploaded != 1 {
		t.Fatalf("%+v", st)
	}
	id, ok := e.d.Lookup("hello.txt")
	if !ok {
		t.Fatal("not in the cloud")
	}
	if c, _ := e.d.Content(id); c != "made here" {
		t.Fatalf("cloud content %q", c)
	}
	if !e.d.MTime(id).Equal(it.MTime) {
		t.Fatalf("mtime %v, want the file's %v", e.d.MTime(id), it.MTime)
	}
	got := e.byInode(t, it.Inode)
	if got.ID != n(id) || got.Dirty || got.Content != store.Available {
		t.Fatalf("after upload: %+v", got)
	}
	if b, err := os.ReadFile(e.c.Path(me, got.ID)); err != nil || string(b) != "made here" {
		t.Fatal("the cache file follows the new ID")
	}
	if n, full, _ := e.c.Cached(ctx, got); n != 9 || !full {
		t.Fatal("an uploaded file is available, checked")
	}
	e.sync(t) // the cloud reports the new file: the same item, not a second one
	var count int
	_ = e.st.View(ctx, func(tx *store.Tx) error {
		kids, _ := tx.VisibleChildren(me, root)
		count = len(kids)
		return nil
	})
	if count != 1 || e.byInode(t, it.Inode).Dirty {
		t.Fatal("duplicated or dirty after the sync")
	}
}

func TestFolderBeforeItsFiles(t *testing.T) {
	e := setup(t)
	e.sync(t)
	dir := e.mkdir(t, n(e.d.RootID), "Projects")
	sub := e.mkdir(t, dir.ID, "2026")
	f := e.newFile(t, sub.ID, "plan.md", "# plan")
	st := e.run(t)
	if st.Created != 2 || st.Uploaded != 1 {
		t.Fatalf("%+v", st)
	}
	id, ok := e.d.Lookup("Projects/2026/plan.md")
	if !ok {
		t.Fatal("not in the cloud under its folders")
	}
	if got := e.byInode(t, f.Inode); got.ID != n(id) || got.ParentID == sub.ID {
		t.Fatalf("children follow their folder's new ID: %+v", got)
	}
}

func TestEditExistingKeepsItsID(t *testing.T) {
	e := setup(t)
	raw := e.d.AddFile(e.d.RootID, "doc.txt", "v1")
	e.sync(t)
	it := e.get(t, n(raw))
	e.write(t, it, "v2 from here")
	e.run(t)
	if c, _ := e.d.Content(raw); c != "v2 from here" {
		t.Fatalf("%q", c)
	}
	if got := e.get(t, n(raw)); got == nil || got.Dirty || got.Inode != it.Inode {
		t.Fatalf("%+v", got)
	}
	sessions := 0
	for _, r := range e.srv.Requests() {
		if strings.HasSuffix(r.Path, "/createUploadSession") {
			sessions++
		}
	}
	if sessions != 1 {
		t.Fatalf("%d uploads", sessions)
	}
}

func big(n int) string {
	b := make([]byte, n)
	for i := range b {
		b[i] = byte('a' + i%23)
	}
	return string(b)
}

func TestLargeFileUploadSession(t *testing.T) {
	e := setup(t)
	e.sync(t)
	data := big(5*unit/2*3 + 7) // 7.5 units: 8 chunks
	it := e.newFile(t, n(e.d.RootID), "video.bin", data)
	e.run(t)
	id, _ := e.d.Lookup("video.bin")
	if c, _ := e.d.Content(id); c != data {
		t.Fatal("content")
	}
	if e.srv.Chunks != 8 || e.srv.Puts != 0 {
		t.Fatalf("%d chunks, %d simple PUTs", e.srv.Chunks, e.srv.Puts)
	}
	if !e.d.MTime(id).Equal(it.MTime) {
		t.Fatal("a session sends the mtime in fileSystemInfo")
	}
	if e.srv.AuthLeaks() != 0 {
		t.Fatal("the token was sent to the upload URL")
	}
}

type flaky struct {
	rt   http.RoundTripper
	left int // requests that go through before the network "goes"
}

func (f *flaky) RoundTrip(r *http.Request) (*http.Response, error) {
	if f.left <= 0 {
		return nil, errors.New("dial tcp: connect: network is unreachable")
	}
	f.left--
	return f.rt.RoundTrip(r)
}

func TestSessionResumesAfterNetworkLoss(t *testing.T) {
	e := setup(t)
	e.sync(t)
	data := big(6 * unit)
	it := e.newFile(t, n(e.d.RootID), "big.iso", data)
	g := e.r.G
	e.r.G = graph.New(graph.Options{BaseURL: e.srv.GraphURL(), NetRetries: -1,
		HTTPClient: &http.Client{Transport: &flaky{rt: e.srv.Client().Transport, left: 4}}}) // session + 3 chunks
	if _, err := e.r.Run(ctx); !graph.IsOffline(err) {
		t.Fatalf("want offline: %v", err)
	}
	var tr store.Transfer
	_ = e.st.View(ctx, func(tx *store.Tx) error {
		q, _ := tx.ItemTransfers(me, it.ID)
		tr = q[0]
		return nil
	})
	if tr.UploadURL == "" || tr.Offset != 3*unit {
		t.Fatalf("progress not saved: %+v", tr)
	}
	e.r.G = g
	e.run(t)
	id, _ := e.d.Lookup("big.iso")
	if c, _ := e.d.Content(id); c != data {
		t.Fatal("content after resume")
	}
	if e.srv.Chunks != 6 {
		t.Fatalf("%d chunks: resumed, not started over", e.srv.Chunks)
	}
}

func TestExpiredSessionStartsOver(t *testing.T) {
	e := setup(t)
	e.sync(t)
	data := big(4 * unit)
	e.newFile(t, n(e.d.RootID), "x.bin", data)
	e.r.G = graph.New(graph.Options{BaseURL: e.srv.GraphURL(), NetRetries: -1,
		HTTPClient: &http.Client{Transport: &flaky{rt: e.srv.Client().Transport, left: 3}}})
	_, _ = e.r.Run(ctx)
	e.srv.SessionsExpire()
	e.r.G = graph.New(graph.Options{BaseURL: e.srv.GraphURL(), NetRetries: -1})
	e.run(t)
	id, ok := e.d.Lookup("x.bin")
	if c, _ := e.d.Content(id); !ok || c != data {
		t.Fatal("content after a new session")
	}
}

func TestConflictKeepsBoth(t *testing.T) {
	e := setup(t)
	raw := e.d.AddFile(e.d.RootID, "report.docx", "v1")
	e.sync(t)
	it := e.get(t, n(raw))
	e.write(t, it, "my edit")
	e.d.Write(raw, "their edit") // before this machine uploads, and before it syncs
	st := e.run(t)
	if st.Conflicts != 1 || st.Uploaded != 1 {
		t.Fatalf("%+v", st)
	}
	if c, _ := e.d.Content(raw); c != "their edit" {
		t.Fatalf("the cloud version was overwritten: %q", c)
	}
	copyID, ok := e.d.Lookup("report (conflict testhost 2026-12-19).docx")
	if !ok {
		t.Fatal("no conflict copy in the cloud")
	}
	if c, _ := e.d.Content(copyID); c != "my edit" {
		t.Fatalf("conflict copy %q", c)
	}
	orig := e.get(t, n(raw))
	if orig.Dirty || orig.Content != store.Online || orig.Inode != it.Inode {
		t.Fatalf("the original is the cloud's version again: %+v", orig)
	}
}

func TestNewFileNameTakenInCloud(t *testing.T) {
	e := setup(t)
	e.sync(t)
	e.newFile(t, n(e.d.RootID), "notes.txt", "mine")
	e.d.AddFile(e.d.RootID, "Notes.TXT", "theirs") // not synced here yet
	e.run(t)
	if id, _ := e.d.Lookup("Notes.TXT"); id != "" {
		if c, _ := e.d.Content(id); c != "theirs" {
			t.Fatal("their file was replaced")
		}
	}
	id, ok := e.d.Lookup("notes (conflict testhost 2026-12-19).txt")
	if c, _ := e.d.Content(id); !ok || c != "mine" {
		t.Fatal("mine is kept under a conflict name")
	}
}

func TestMoveAndDelete(t *testing.T) {
	e := setup(t)
	a := e.d.AddFolder(e.d.RootID, "A")
	f := e.d.AddFile(e.d.RootID, "f.txt", "f")
	g := e.d.AddFile(e.d.RootID, "g.txt", "g")
	e.sync(t)
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		it, _ := tx.Get(me, n(f))
		it.Name, it.ParentID, it.LocalMeta = "moved.txt", n(a), true
		_ = tx.Put(it)
		_ = tx.Enqueue(me, it.ID, store.KindMove)
		gi, _ := tx.Get(me, n(g))
		gi.LocalDeleted = true
		_ = tx.Put(gi)
		return tx.Enqueue(me, gi.ID, store.KindDelete)
	})
	st := e.run(t)
	if st.Moved != 1 || st.Deleted != 1 {
		t.Fatalf("%+v", st)
	}
	if id, ok := e.d.Lookup("A/moved.txt"); !ok || id != f {
		t.Fatal("not moved in the cloud")
	}
	if _, ok := e.d.Content(g); ok {
		t.Fatal("not deleted in the cloud")
	}
	if e.get(t, n(g)) != nil || e.get(t, n(f)).LocalMeta {
		t.Fatal("store not settled")
	}
}

func TestLockedDeleteWaits(t *testing.T) {
	e := setup(t)
	g := e.d.AddFile(e.d.RootID, "open.xlsx", "x")
	e.sync(t)
	e.srv.Locked = map[string]bool{g: true}
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		gi, _ := tx.Get(me, n(g))
		gi.LocalDeleted = true
		_ = tx.Put(gi)
		return tx.Enqueue(me, gi.ID, store.KindDelete)
	})
	st := e.run(t)
	if st.Failed != 1 {
		t.Fatalf("%+v", st)
	}
	var tr store.Transfer
	_ = e.st.View(ctx, func(tx *store.Tx) error { q, _ := tx.Queue(); tr = q[0]; return nil })
	if tr.Attempts != 1 || tr.NextTry <= e.day.UnixNano() || !strings.Contains(tr.LastError, "423") {
		t.Fatalf("%+v", tr)
	}
	if st := e.run(t); st.Failed != 0 || st.Deleted != 0 { // not due yet
		t.Fatalf("retried too soon: %+v", st)
	}
}

func TestOpenFileWaits(t *testing.T) {
	e := setup(t)
	e.sync(t)
	it := e.newFile(t, n(e.d.RootID), "log.txt", "x")
	e.open[it.Inode] = true
	if st := e.run(t); st.Waiting != 1 || st.Uploaded != 0 {
		t.Fatalf("%+v", st)
	}
	delete(e.open, it.Inode)
	if st := e.run(t); st.Uploaded != 1 {
		t.Fatalf("%+v", st)
	}
}

func TestQuotaFull(t *testing.T) {
	e := setup(t)
	e.sync(t)
	e.srv.Script("POST /v1.0/drives/"+me+"/items/"+n(e.d.RootID)+":/full.txt:/createUploadSession",
		graphtest.Response{Status: 507, Body: `{"error":{"code":"quotaLimitReached","message":"full"}}`})
	e.newFile(t, n(e.d.RootID), "full.txt", "x")
	st := e.run(t)
	var tr store.Transfer
	_ = e.st.View(ctx, func(tx *store.Tx) error { q, _ := tx.Queue(); tr = q[0]; return nil })
	if st.Failed != 1 || tr.NextTry != e.day.Add(time.Hour).UnixNano() {
		t.Fatalf("%+v %+v", st, tr)
	}
}

func TestConflictName(t *testing.T) {
	d := time.Date(2026, 1, 2, 0, 0, 0, 0, time.UTC)
	for in, want := range map[string]string{
		"a.txt":       "a (conflict pc 2026-01-02).txt",
		"archive.tar": "archive (conflict pc 2026-01-02).tar",
		".bashrc":     ".bashrc (conflict pc 2026-01-02)",
		"README":      "README (conflict pc 2026-01-02)",
	} {
		if got := ConflictName(in, "pc", d); got != want {
			t.Errorf("%q → %q, want %q", in, got, want)
		}
	}
	if got := ConflictName("a.txt", "bad:host", d); strings.Contains(got, ":") {
		t.Fatal(got)
	}
}

func TestOrphanIsMadeAgainInCloud(t *testing.T) {
	e := setup(t)
	d := e.d.AddFolder(e.d.RootID, "D")
	sub := e.d.AddFolder(d, "sub")
	f := e.d.AddFile(sub, "work.txt", "v1")
	e.sync(t)
	e.write(t, e.get(t, n(f)), "my unsent work")
	e.d.Delete(d) // deleted in the cloud (another device) before the change went up
	e.sync(t)
	st := e.run(t)
	if st.Created != 2 || st.Uploaded != 1 {
		t.Fatalf("%+v", st)
	}
	id, ok := e.d.Lookup("D/sub/work.txt")
	if c, _ := e.d.Content(id); !ok || c != "my unsent work" {
		t.Fatal("the local change was not made again in the cloud")
	}
	var left int
	_ = e.st.View(ctx, func(tx *store.Tx) error {
		q, _ := tx.Queue()
		left = len(q)
		return nil
	})
	if left != 0 {
		t.Fatalf("%d left in the queue", left)
	}
}

func (e *env) deleteHere(t *testing.T, raw string) {
	t.Helper()
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		it, _ := tx.Get(me, n(raw))
		it.LocalDeleted = true
		_ = tx.Put(it)
		return tx.Enqueue(me, it.ID, store.KindDelete)
	})
}

func TestMassDeletionHeldUntilConfirmed(t *testing.T) {
	e := setup(t)
	e.r.DeleteLimit = 3
	dir := e.d.AddFolder(e.d.RootID, "Photos")
	for _, name := range []string{"1.jpg", "2.jpg", "3.jpg", "4.jpg"} {
		e.d.AddFile(dir, name, name)
	}
	small := e.d.AddFile(e.d.RootID, "one.txt", "x")
	e.sync(t)
	e.deleteHere(t, small) // 1 item: under the limit
	if st := e.run(t); st.Deleted != 1 || st.Held != 0 {
		t.Fatalf("%+v", st)
	}
	e.deleteHere(t, dir) // one folder, 5 items with what it holds
	st := e.run(t)
	if st.Held != 5 || st.Deleted != 0 {
		t.Fatalf("%+v: held, not deleted", st)
	}
	if _, ok := e.d.Lookup("Photos/3.jpg"); !ok {
		t.Fatal("deleted in the cloud before a confirmation")
	}
	var held int64
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { held, err = tx.Meta(store.MetaDeletesHeld); return })
	if held != 5 {
		t.Fatalf("status shows %d held", held)
	}
	if n, err := ConfirmDeletes(ctx, e.st); err != nil || n != 5 {
		t.Fatalf("confirm: %d %v", n, err)
	}
	if st := e.run(t); st.Deleted != 1 || st.Held != 0 {
		t.Fatalf("after confirming: %+v", st)
	}
	if _, ok := e.d.Lookup("Photos"); ok {
		t.Fatal("not deleted after the confirmation")
	}
}

// rm -r deletes each file, then the folder: every item once in the count (it said 421 for a folder of 210
// files — each file counted again inside the folder's subtree), and ConfirmDeletes says the same number.
func TestMassDeletionCountsEachItemOnce(t *testing.T) {
	e := setup(t)
	e.r.DeleteLimit = 3
	dir := e.d.AddFolder(e.d.RootID, "Photos")
	var files []string
	for _, name := range []string{"1.jpg", "2.jpg", "3.jpg", "4.jpg"} {
		files = append(files, e.d.AddFile(dir, name, name))
	}
	e.sync(t)
	for _, f := range files {
		e.deleteHere(t, f)
	}
	e.deleteHere(t, dir)
	if st := e.run(t); st.Held != 5 {
		t.Fatalf("%+v: the folder and its 4 files, each once", st)
	}
	if n, err := ConfirmDeletes(ctx, e.st); err != nil || n != 5 {
		t.Fatalf("confirm: %d %v", n, err)
	}
}

// After rm -r is confirmed, one DELETE for the folder — not one per file it held (211 calls for a folder
// of 210 files, minutes of work).
func TestFolderDeleteCoversItsFiles(t *testing.T) {
	e := setup(t)
	dir := e.d.AddFolder(e.d.RootID, "Photos")
	var files []string
	for _, name := range []string{"1.jpg", "2.jpg", "3.jpg"} {
		files = append(files, e.d.AddFile(dir, name, name))
	}
	e.sync(t)
	for _, f := range files {
		e.deleteHere(t, f)
	}
	e.deleteHere(t, dir)
	if st := e.run(t); st.Deleted == 0 {
		t.Fatalf("%+v", st)
	}
	n := 0
	for _, r := range e.srv.Requests() {
		if r.Method == "DELETE" {
			n++
		}
	}
	if n != 1 {
		t.Fatalf("%d DELETE calls, want the folder's only", n)
	}
	if _, ok := e.d.Lookup("Photos"); ok {
		t.Fatal("not deleted")
	}
	// listed as recently deleted, to bring back: the folder (its files went with it)
	_ = e.st.View(ctx, func(tx *store.Tx) error {
		bin, _ := tx.Bin(10)
		if len(bin) != 1 || bin[0].Path != "Photos" || !bin[0].Dir {
			t.Fatalf("bin %+v", bin)
		}
		return nil
	})
	var q []store.Transfer
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { q, err = tx.Queue(); return })
	if len(q) != 0 {
		t.Fatalf("left in the queue: %+v", q)
	}
}

// Files go up several at a time, as OneDrive's own (one after another, a folder of small files took
// minutes); structure changes still run alone, in order.
func TestFilesUploadInParallel(t *testing.T) {
	e := setup(t)
	e.sync(t)
	e.srv.WriteDelay = 80 * time.Millisecond
	root := n(e.d.RootID)
	for i := 0; i < 8; i++ {
		e.newFile(t, root, fmt.Sprintf("f%d.txt", i), "x")
	}
	start := time.Now()
	st := e.run(t)
	if st.Uploaded != 8 {
		t.Fatalf("%+v", st)
	}
	if m := e.srv.MaxInflight(); m < 3 || m > Parallel {
		t.Fatalf("%d at once, want 3..%d", m, Parallel)
	}
	if d := time.Since(start); d > 8*80*time.Millisecond*3/4 {
		t.Fatalf("took %v: not in parallel", d)
	}
}

// "Keep" on a held mass deletion (the notice's button, as OneDrive's own Restore): the deletions are
// dropped, the items show again (their contents come back from the cloud when opened), nothing is
// deleted in the cloud, and the changes come back so the mount can show them.
func TestKeepDeletes(t *testing.T) {
	e := setup(t)
	e.r.DeleteLimit = 3
	dir := e.d.AddFolder(e.d.RootID, "Photos")
	var files []string
	for _, name := range []string{"1.jpg", "2.jpg", "3.jpg", "4.jpg"} {
		files = append(files, e.d.AddFile(dir, name, name))
	}
	e.sync(t)
	for _, f := range files {
		e.deleteHere(t, f)
	}
	e.deleteHere(t, dir)
	if st := e.run(t); st.Held != 5 {
		t.Fatalf("%+v", st)
	}
	kept, changes, err := KeepDeletes(ctx, e.st)
	if err != nil || kept != 5 || len(changes) != 5 {
		t.Fatalf("%d %d %v", kept, len(changes), err)
	}
	if st := e.run(t); st.Deleted != 0 || st.Held != 0 {
		t.Fatalf("%+v", st)
	}
	_ = e.st.View(ctx, func(tx *store.Tx) error {
		q, _ := tx.Queue()
		it, _ := tx.Get(me, n(files[2]))
		held, _ := tx.Meta(store.MetaDeletesHeld)
		if len(q) != 0 || it == nil || it.LocalDeleted || held != 0 {
			t.Fatalf("queue %v item %+v held %d", q, it, held)
		}
		return nil
	})
	if _, ok := e.d.Lookup("Photos/3.jpg"); !ok {
		t.Fatal("deleted in the cloud")
	}
}

// One save, one version: a simple PUT then a PATCH of the file's time made two versions on OneDrive for
// each save (Version history showed 6 for 3 saves). An upload session takes the time when made.
func TestOneSaveOneVersion(t *testing.T) {
	e := setup(t)
	id := e.d.AddFile(e.d.RootID, "a.txt", "one")
	e.sync(t)
	it := e.get(t, n(id))
	e.write(t, it, "two")
	root := n(e.d.RootID)
	nw := e.newFile(t, root, "b.txt", "new")
	if st := e.run(t); st.Uploaded != 2 {
		t.Fatalf("%+v", st)
	}
	for _, r := range e.srv.Requests() {
		if r.Method == "PATCH" {
			t.Fatalf("a second change after the upload: %s %s", r.Method, r.Path)
		}
	}
	if c, _ := e.d.Content(id); c != "two" {
		t.Fatalf("%q", c)
	}
	bid, _ := e.d.Lookup("b.txt")
	if !e.d.MTime(bid).Equal(nw.MTime) || !e.d.MTime(id).Equal(e.byInode(t, it.Inode).MTime) {
		t.Fatal("the file's time not kept")
	}
}
