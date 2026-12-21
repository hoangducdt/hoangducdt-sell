package gdrive_test

import (
	"bytes"
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"sell-onedrive/internal/content"
	"sell-onedrive/internal/delta"
	"sell-onedrive/internal/gdrive"
	"sell-onedrive/internal/gdrivetest"
	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/queue"
	"sell-onedrive/internal/remote"
	"sell-onedrive/internal/store"
)

var ctx = context.Background()

const root = "root0"

type env struct {
	srv *gdrivetest.Server
	g   *gdrive.Client
	st  *store.Store
	c   *content.Cache
	y   *delta.Syncer
	r   *queue.Runner
	t   *testing.T
}

func setup(t *testing.T) *env {
	t.Helper()
	srv := gdrivetest.New(t)
	g := gdrive.New(gdrive.Options{API: srv.URL, Upload: srv.URL + "/upload",
		HTTP: graph.Options{NetRetries: -1, MaxRetries: 3, BaseDelay: time.Millisecond}})
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	c, err := content.New(filepath.Join(t.TempDir(), "cache"), st, g, content.Options{BlockSize: 4096, ReadAhead: -1})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(c.Close)
	return &env{srv: srv, g: g, st: st, c: c, t: t, y: &delta.Syncer{G: g, S: st}, r: &queue.Runner{G: g, S: st, C: c, Host: "pc", ChunkSize: 256 << 10}}
}

func (e *env) sync() {
	e.t.Helper()
	if _, err := e.y.Sync(ctx); err != nil {
		e.t.Fatal(err)
	}
}

func (e *env) run() queue.Stats {
	e.t.Helper()
	s, err := e.r.Run(ctx)
	if err != nil {
		e.t.Fatal(err)
	}
	return s
}

// tree is what shows: paths, folders with a slash.
func (e *env) tree() string {
	e.t.Helper()
	var out []string
	_ = e.st.View(ctx, func(tx *store.Tx) error {
		var walk func(id, at string)
		walk = func(id, at string) {
			kids, _ := tx.VisibleChildren(root, id)
			for _, k := range kids {
				p := at + k.Name
				if k.Dir {
					out = append(out, p+"/")
					walk(k.ID, p+"/")
				} else {
					out = append(out, p)
				}
			}
		}
		walk(root, "")
		return nil
	})
	sortStrings(out)
	return strings.Join(out, "\n")
}

func sortStrings(s []string) {
	for i := range s {
		for j := i; j > 0 && s[j] < s[j-1]; j-- {
			s[j], s[j-1] = s[j-1], s[j]
		}
	}
}

func (e *env) item(id string) (it *store.Item) {
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { it, err = tx.Get(root, id); return })
	return it
}

func (e *env) read(id string) string {
	e.t.Helper()
	it := e.item(id)
	p := make([]byte, it.Size)
	if n, err := e.c.ReadAt(ctx, it, p, 0); err != nil && err != io.EOF {
		e.t.Fatal(err)
	} else {
		p = p[:n]
	}
	e.c.Wait()
	return string(p)
}

// write does what the file system does for a change made here.
func (e *env) write(it *store.Item, data string) *store.Item {
	e.t.Helper()
	p := e.c.Path(it.DriveID, it.ID)
	_ = os.MkdirAll(filepath.Dir(p), 0o700)
	if err := os.WriteFile(p, []byte(data), 0o600); err != nil {
		e.t.Fatal(err)
	}
	it.Size, it.MTime, it.Dirty, it.Content = int64(len(data)), time.Date(2025, 5, 6, 7, 8, 9, 0, time.UTC), true, store.Available
	if err := e.st.Update(ctx, func(tx *store.Tx) error {
		return errors.Join(tx.Put(it), e.c.MarkLocal(tx, it), tx.Enqueue(it.DriveID, it.ID, store.KindUpload))
	}); err != nil {
		e.t.Fatal(err)
	}
	return it
}

func (e *env) newFile(parent, name, data string) *store.Item {
	return e.write(&store.Item{DriveID: root, ID: store.NewLocalID(), ParentDrive: root, ParentID: parent, Name: name, Scope: "me"}, data)
}

func (e *env) move(id, parent, name string) {
	it := e.item(id)
	it.Name, it.ParentID, it.LocalMeta = name, parent, true
	_ = e.st.Update(ctx, func(tx *store.Tx) error { return errors.Join(tx.Put(it), tx.Enqueue(root, id, store.KindMove)) })
}

func TestListThenChanges(t *testing.T) {
	e := setup(t)
	work := e.srv.Add(root, "Work", gdrivetest.Folder, "")
	a := e.srv.Add(work, "a.txt", "text/plain", "one")
	e.srv.Add(root, "b/c.txt", "text/plain", "slash")
	d1 := e.srv.Add(root, "same.pdf", "application/pdf", "1")
	d2 := e.srv.Add(root, "same.pdf", "application/pdf", "2")
	doc := e.srv.Add(work, "Plan", "application/vnd.google-apps.document", "")
	e.srv.Add("", "from someone.txt", "text/plain", "shared, not in My Drive")
	e.sync()
	// IDs go down: d2 is listed before d1, so d1 is the one told apart
	want := "Work/\nWork/Plan.gdoc.html\nWork/a.txt\nb∕c.txt\nsame (" + d1 + ").pdf\nsame.pdf"
	if got := e.tree(); got != want {
		t.Fatalf("%s\n--- want\n%s", got, want)
	}
	if e.read(d2) != "2" || e.read(d1) != "1" || e.read(a) != "one" {
		t.Fatal("content")
	}
	if it := e.item(a); it.Content != store.Available {
		t.Fatal("not checked against its MD5")
	}
	if p := e.read(doc); !strings.Contains(p, "https://drive.google.com/open?id="+doc) || !e.item(doc).ReadOnly || e.item(doc).Content != store.Available {
		t.Fatalf("an online document is a read-only page that opens it: %q %+v", p, e.item(doc))
	}

	// the other of the two goes: the name given stays; then changes of every kind
	e.srv.Edit(d2, func(f *gdrivetest.File) { f.Trashed = true })
	e.srv.Edit(a, func(f *gdrivetest.File) { f.Name, f.Parent = "moved.txt", root })
	e.srv.Edit(work, func(f *gdrivetest.File) { f.Trashed = true })
	e.sync()
	if got := e.tree(); got != "b∕c.txt\nmoved.txt\nsame ("+d1+").pdf" {
		t.Fatal(got)
	}
	e.srv.Edit(work, func(f *gdrivetest.File) { f.Trashed = true })
	if err := e.g.Restore(ctx, remote.Ref{DriveID: root, ID: work}); err != nil {
		t.Fatal(err)
	}
	e.srv.Remove(d1)
	e.sync()
	if got := e.tree(); got != "Work/\nWork/Plan.gdoc.html\nb∕c.txt\nmoved.txt" {
		t.Fatal(got)
	}
	// the place in the changes refused: listed again, what is gone goes
	e.srv.Remove(a)
	e.srv.Forget()
	if st, err := e.y.Sync(ctx); err != nil || st.Resyncs != 1 {
		t.Fatalf("%+v %v", st, err)
	}
	if got := e.tree(); got != "Work/\nWork/Plan.gdoc.html\nb∕c.txt" {
		t.Fatal(got)
	}
}

func TestUploadsMovesDeletes(t *testing.T) {
	e := setup(t)
	old := e.srv.Add(root, "old.txt", "text/plain", "v1")
	e.sync()
	data := strings.Repeat("0123456789abcdef", 40<<10) // 640 KiB: 3 chunks
	it := e.newFile(root, "big.bin", data)
	e.newFile(root, "empty", "")
	ch := e.item(old)
	e.write(ch, "v2")
	if s := e.run(); s.Uploaded != 3 || s.Failed != 0 {
		t.Fatalf("%+v", s)
	}
	if f := e.srv.Named("big.bin"); len(f) != 1 || string(f[0].Data) != data || !f[0].Modified.Equal(it.MTime) {
		t.Fatalf("%d files", len(f))
	}
	if f := e.srv.File(old); string(f.Data) != "v2" || !f.Modified.Equal(ch.MTime) {
		t.Fatalf("%q %v", f.Data, f.Modified)
	}
	if len(e.srv.Named("empty")) != 1 {
		t.Fatal("the empty file")
	}
	e.sync()
	if got := e.tree(); got != "big.bin\nempty\nold.txt" { // the same items, not second ones
		t.Fatal(got)
	}
	// emptied, then moved and renamed: the time stays the file's
	e.write(e.item(old), "")
	dir := e.srv.Add(root, "Dir", gdrivetest.Folder, "")
	e.sync()
	e.move(old, dir, "new.txt")
	e.run()
	if f := e.srv.File(old); f.Name != "new.txt" || f.Parent != dir || len(f.Data) != 0 || !f.Modified.Equal(time.Date(2025, 5, 6, 7, 8, 9, 0, time.UTC)) {
		t.Fatalf("%+v", f)
	}
	if err := e.g.Delete(ctx, remote.Ref{DriveID: root, ID: old}); err != nil || !e.srv.File(old).Trashed {
		t.Fatal("deleting puts it in the bin")
	}
	if _, err := e.g.Get(ctx, remote.Ref{DriveID: root, ID: old}); !errors.Is(err, remote.ErrNotFound) {
		t.Fatalf("in the bin: %v", err)
	}
}

// What only shows here never becomes the name there.
func TestMoveKeepsTheCloudName(t *testing.T) {
	e := setup(t)
	dir := e.srv.Add(root, "Dir", gdrivetest.Folder, "")
	slash := e.srv.Add(root, "a/b", "text/plain", "x")
	one := e.srv.Add(root, "same.txt", "text/plain", "1")
	e.srv.Add(root, "same.txt", "text/plain", "2")
	doc := e.srv.Add(root, "Plan", "application/vnd.google-apps.document", "")
	e.sync()
	for _, id := range []string{slash, one, doc} {
		e.move(id, dir, e.item(id).Name)
	}
	e.run()
	for id, want := range map[string]string{slash: "a/b", one: "same.txt", doc: "Plan"} {
		if f := e.srv.File(id); f.Name != want || f.Parent != dir {
			t.Errorf("%q in %s, want %q moved", f.Name, f.Parent, want)
		}
	}
	e.move(doc, dir, "Plan 2.gdoc.html")
	e.run()
	if n := e.srv.File(doc).Name; n != "Plan 2" {
		t.Errorf("renamed to %q", n)
	}
}

// The last answer lost: the session has the file, nothing is sent twice.
func TestLostAnswerMakesNoSecondFile(t *testing.T) {
	e := setup(t)
	e.sync()
	it := e.newFile(root, "once.bin", "content")
	e.srv.LoseLastAnswer()
	if _, err := e.r.Run(ctx); !remote.IsOffline(err) {
		t.Fatalf("the connection was cut: %v", err)
	}
	e.retry(it)
	if s := e.run(); s.Uploaded != 1 {
		t.Fatalf("%+v", s)
	}
	if f := e.srv.Named("once.bin"); len(f) != 1 {
		t.Fatalf("%d files", len(f))
	}
	// the session forgotten as well: the file there is recognised by its content
	it = e.newFile(root, "twice.bin", "other content")
	e.srv.LoseLastAnswer()
	if _, err := e.r.Run(ctx); !remote.IsOffline(err) {
		t.Fatalf("the connection was cut: %v", err)
	}
	e.srv.ExpireSessions()
	e.retry(it)
	if s := e.run(); s.Uploaded != 1 || s.Conflicts != 0 {
		t.Fatalf("%+v", s)
	}
	if f := e.srv.Named("twice.bin"); len(f) != 1 {
		t.Fatalf("%d files", len(f))
	}
	e.sync()
	if got := e.tree(); got != "once.bin\ntwice.bin" {
		t.Fatal(got)
	}
}

func (e *env) retry(it *store.Item) {
	e.t.Helper()
	if err := e.st.Update(ctx, func(tx *store.Tx) error {
		q, err := tx.ItemTransfers(it.DriveID, it.ID)
		for _, tr := range q {
			tr.NextTry = 0
			err = errors.Join(err, tx.UpdateTransfer(&tr))
		}
		return err
	}); err != nil {
		e.t.Fatal(err)
	}
}

// Drive has no "only if unchanged": a version saved elsewhere while this one goes up must not be replaced.
func TestNewerVersionIsNeverReplaced(t *testing.T) {
	e := setup(t)
	id := e.srv.Add(root, "doc.txt", "text/plain", "base")
	e.sync()
	mine := strings.Repeat("mine", 100<<10) // 2 chunks
	e.write(e.item(id), mine)
	e.srv.OnChunk(func() { e.srv.Write(id, "theirs") })
	e.run()
	if f := e.srv.File(id); string(f.Data) != "theirs" {
		t.Fatal("the newer version was replaced")
	}
	s := e.run()
	s2 := e.run()
	if s.Conflicts+s2.Conflicts != 1 {
		t.Fatalf("%+v %+v", s, s2)
	}
	e.sync()
	if f := e.srv.File(id); string(f.Data) != "theirs" || strings.Count(e.tree(), "\n") != 1 {
		t.Fatalf("both are kept: %s", e.tree())
	}
	if e.read(id) != "theirs" {
		t.Fatal("the cloud's version here")
	}
}

func TestANewFileMeetsOneOfItsName(t *testing.T) {
	e := setup(t)
	e.sync()
	e.srv.Add(root, "x.txt", "text/plain", "theirs")
	e.newFile(root, "x.txt", "mine")
	e.run()
	e.run()
	if f := e.srv.Named("x.txt"); len(f) != 1 || string(f[0].Data) != "theirs" {
		t.Fatalf("%+v", f)
	}
	e.sync()
	if strings.Count(e.tree(), "\n") != 1 {
		t.Fatal(e.tree())
	}
	dir := e.srv.Add(root, "Dir", gdrivetest.Folder, "")
	if _, err := e.g.Mkdir(ctx, remote.Ref{DriveID: root, ID: root}, "Dir"); !errors.Is(err, remote.ErrNameTaken) {
		t.Fatal(err)
	}
	if it, err := e.g.Child(ctx, remote.Ref{DriveID: root, ID: root}, "Dir"); err != nil || it.ID != dir || !it.Dir {
		t.Fatalf("%+v %v", it, err)
	}
	if _, err := e.g.Child(ctx, remote.Ref{DriveID: root, ID: root}, "dir"); !errors.Is(err, remote.ErrNotFound) {
		t.Fatalf("names differ by case: %v", err) // (Drive's query does not)
	}
}

func TestSlowDownIsWaitedFor(t *testing.T) {
	e := setup(t)
	e.srv.Add(root, "a", "text/plain", "x")
	e.srv.Limit(2)
	e.sync()
	if e.tree() != "a" {
		t.Fatal(e.tree())
	}
	e.srv.Limit(50)
	_, err := e.g.Account(ctx)
	var ae *graph.APIError
	if !errors.As(err, &ae) || ae.Code != "rateLimitExceeded" || !strings.HasPrefix(err.Error(), "google: HTTP 403") {
		t.Fatal(err)
	}
	e.srv.Limit(0)
	if a, err := e.g.Account(ctx); err != nil || a.DriveID != root || a.Total != 1000000 || a.Used != 400 || a.Remaining != 999600 {
		t.Fatalf("%+v %v", a, err)
	}
}

func TestErrors(t *testing.T) {
	for body, want := range map[string]error{
		`{"error":{"code":403,"errors":[{"reason":"storageQuotaExceeded"}]}}`:           remote.ErrFull,
		`{"error":{"code":400,"errors":[{"reason":"invalid","location":"pageToken"}]}}`: remote.ErrResync,
		`{"error":{"code":404,"errors":[{"reason":"notFound","location":"fileId"}]}}`:   remote.ErrNotFound,
	} {
		status := 400
		for _, s := range []int{403, 404} {
			if strings.Contains(body, `"code":`+map[int]string{403: "403", 404: "404"}[s]) {
				status = s
			}
		}
		if err := error(gdrive.ParseError(status, []byte(body))); !errors.Is(err, want) {
			t.Errorf("%s: %v", body, err)
		}
	}
	if e := gdrive.ParseError(400, []byte(`{"error":"invalid_grant","error_description":"revoked"}`)); e.Code != "invalid_grant" || e.Message != "revoked" {
		t.Errorf("%+v", e)
	}
}

func TestVersionsAndLinks(t *testing.T) {
	e := setup(t)
	id := e.srv.Add(root, "v.txt", "text/plain", "first")
	e.srv.Write(id, "second one")
	r := remote.Ref{DriveID: root, ID: id}
	vs, err := e.g.Versions(ctx, r)
	if err != nil || len(vs) != 2 || vs[0].Size != 10 || vs[1].Size != 5 {
		t.Fatalf("%+v %v", vs, err)
	}
	b, err := e.g.OpenVersion(ctx, r, vs[1].ID)
	if err != nil {
		t.Fatal(err)
	}
	got, _ := io.ReadAll(b)
	b.Close()
	if string(got) != "first" {
		t.Fatalf("%q", got)
	}
	if err := e.g.RestoreVersion(ctx, r, vs[1].ID); err != nil {
		t.Fatal(err)
	}
	if f := e.srv.File(id); string(f.Data) != "first" {
		t.Fatalf("%q", f.Data)
	}
	if u, err := e.g.Share(ctx, r, true); err != nil || u != "https://drive.example/"+id {
		t.Fatal(u, err)
	}
	doc := e.srv.Add(root, "Doc", "application/vnd.google-apps.document", "")
	if _, err := e.g.StartUpload(ctx, remote.Target{Item: remote.Ref{DriveID: root, ID: doc}}); err == nil {
		t.Fatal("a file sent over an online document")
	}
}

func TestNames(t *testing.T) {
	n := (&gdrive.Client{}).Names()
	for _, ok := range []string{"CON", "a:b?.txt", "ends with.", strings.Repeat("x", 255)} {
		if err := n.Check(ok); err != nil {
			t.Errorf("%q: %v", ok, err)
		}
	}
	for _, bad := range []string{"", "..", "a/b", strings.Repeat("ộ", 100)} {
		if n.Check(bad) == nil {
			t.Errorf("%q taken", bad)
		}
	}
	for name, want := range map[string]string{"a.pdf": "a (ID).pdf", "no ext": "no ext (ID)", ".hidden": ".hidden (ID)", "P.gdoc.html": "P (ID).gdoc.html"} {
		if got := n.Distinct(name, "ID"); got != want {
			t.Errorf("%q → %q, want %q", name, got, want)
		}
	}
	long := strings.Repeat("ộ", 84) + ".txt" // 256 bytes
	if d := n.Distinct(long, strings.Repeat("i", 33)); len(d) > 255 || !strings.HasSuffix(d, ").txt") || n.Check(d) != nil {
		t.Errorf("%d bytes: %q", len(d), d)
	}
	if bytes.ContainsRune([]byte(long), 0) {
		t.Fatal()
	}
}

// A file saved again right after it was sent: the sync then brings back the version sent before — the size
// and the time here stay the newer ones (a wrong size cut the file short, and sent it once more).
func TestTheEchoOfAnUploadKeepsANewerSave(t *testing.T) {
	e := setup(t)
	e.sync()
	e.newFile(root, "x.txt", "one")
	e.run()
	id := e.srv.Named("x.txt")[0].ID
	it := e.write(e.item(id), "two, longer")
	e.sync()
	if got := e.item(id); got.Size != it.Size || !got.MTime.Equal(it.MTime) || !got.Dirty {
		t.Fatalf("size %d, time %v, dirty %v", got.Size, got.MTime, got.Dirty)
	}
	e.run()
	if got := e.item(id); got.Dirty || string(e.srv.File(id).Data) != "two, longer" {
		t.Fatalf("sent once is enough: %+v", got)
	}
}

// Deleted (or moved away) here and made again under the same name before that was sent: no second folder,
// no conflict copy, nothing that fails.
func TestANameFreedHereIsWaitedFor(t *testing.T) {
	e := setup(t)
	dir := e.srv.Add(root, "Dir", gdrivetest.Folder, "")
	gone := e.srv.Add(root, "gone.txt", "text/plain", "old")
	away := e.srv.Add(root, "away.txt", "text/plain", "moved")
	e.sync()
	nd := &store.Item{DriveID: root, ID: store.NewLocalID(), ParentDrive: root, ParentID: root, Name: "Dir", Scope: "me", Dir: true}
	if err := e.st.Update(ctx, func(tx *store.Tx) error {
		return errors.Join(tx.Put(nd), tx.Enqueue(root, nd.ID, store.KindMkdir))
	}); err != nil {
		t.Fatal(err)
	}
	e.newFile(root, "gone.txt", "new")
	e.newFile(root, "away.txt", "another")
	for _, id := range []string{dir, gone} {
		it := e.item(id)
		it.LocalDeleted = true
		if err := e.st.Update(ctx, func(tx *store.Tx) error {
			return errors.Join(tx.Put(it), tx.Enqueue(root, id, store.KindDelete))
		}); err != nil {
			t.Fatal(err)
		}
	}
	e.move(away, root, "elsewhere.txt")
	if s := e.run(); s.Failed+s.Conflicts+s.Waiting != 0 || s.Created != 1 || s.Uploaded != 2 || s.Deleted != 2 || s.Moved != 1 {
		t.Fatalf("%+v", s)
	}
	for name, data := range map[string]string{"gone.txt": "new", "away.txt": "another", "elsewhere.txt": "moved"} {
		if f := e.srv.Named(name); len(f) != 1 || string(f[0].Data) != data {
			t.Errorf("%s: %+v", name, f)
		}
	}
	if f := e.srv.Named("Dir"); len(f) != 1 || f[0].ID == dir || !e.srv.File(dir).Trashed {
		t.Errorf("%+v", f)
	}
}

// audit 6.160.8 R1-08: a create whose answer was lost was sent again (POST is retried after a cut connection):
// two folders, two empty files of the same name. Made with an ID of its own now, a create sent again finds it.
func TestCreateSentAgainMakesOne(t *testing.T) {
	srv := gdrivetest.New(t)
	g := gdrive.New(gdrive.Options{API: srv.URL, Upload: srv.URL + "/upload",
		HTTP: graph.Options{NetRetries: 2, MaxRetries: 3, BaseDelay: time.Millisecond}})
	root := remote.Ref{DriveID: "root0", ID: "root0"}
	srv.LoseCreateAnswer()
	d, err := g.Mkdir(ctx, root, "Dir")
	if err != nil || d.Name != "Dir" {
		t.Fatalf("%+v %v", d, err)
	}
	srv.LoseCreateAnswer()
	f, err := g.PutEmpty(ctx, remote.Target{Parent: root, Name: "empty.txt", MTime: time.Unix(1700000000, 0)})
	if err != nil || f.Name != "empty.txt" {
		t.Fatalf("%+v %v", f, err)
	}
	if n, m := len(srv.Named("Dir")), len(srv.Named("empty.txt")); n != 1 || m != 1 {
		t.Fatalf("%d folders, %d files", n, m)
	}
}

// audit 6.160.8 R1-09: the last chunk is sent only once the version is checked; a 503 on it, a version saved
// elsewhere during the wait, and the chunk sent again (in the HTTP client) replaced it. Checked again each try.
func TestRetryLastChunkRechecksVersion(t *testing.T) {
	e := setup(t)
	id := e.srv.Add(root, "doc.txt", "text/plain", "base")
	e.sync()
	e.write(e.item(id), strings.Repeat("mine", 100<<10)) // 2 chunks
	e.srv.OnChunk(func() { e.srv.FailChunk(func() { e.srv.Write(id, "theirs") }) })
	e.run()
	if f := e.srv.File(id); string(f.Data) != "theirs" {
		t.Fatal("the newer version was replaced by a chunk sent again")
	}
}

// audit 6.160.8 R1-10: two "a.txt" — one shows as "a (<its ID>).txt" — and a real file of that very name:
// two items of one name in the folder (a lookup finds one, the listing shows both). The name made is
// checked like any other: taken, the ID goes on again.
func TestGeneratedDistinctNameAlreadyExists(t *testing.T) {
	e := setup(t)
	b := e.srv.Add(root, "a.txt", "text/plain", "two") // (made first: listed last — the others are named before it)
	e.srv.Add(root, "a.txt", "text/plain", "one")
	e.srv.Add(root, "a ("+b+").txt", "text/plain", "three")
	e.sync()
	got := e.tree()
	seen := map[string]bool{}
	for _, n := range strings.Split(strings.TrimSpace(got), "\n") {
		if seen[n] {
			t.Fatalf("%q twice:\n%s", n, got)
		}
		seen[n] = true
	}
	if len(seen) != 3 {
		t.Fatalf("%s", got)
	}
	e.sync() // (the same names the next time)
	if again := e.tree(); again != got {
		t.Fatalf("%s\n→\n%s", got, again)
	}
}

// audit 6.160.8 R1-22: a new folder in a pinned one, its file listed on a page before it: the file came
// unpinned (its folder not known yet), the folder pinned after — the file never kept on this machine.
func TestPinnedParentArrivesAfterChild(t *testing.T) {
	e := setup(t)
	p := e.srv.Add(root, "Keep", "application/vnd.google-apps.folder", "")
	e.sync()
	_ = e.st.Update(ctx, func(tx *store.Tx) error { _, err := tx.SetPinned(root, p, true); return err })
	n := e.srv.Add(p, "New", "application/vnd.google-apps.folder", "")
	c := e.srv.Add(n, "c.txt", "text/plain", "data")
	e.srv.Edit(n, func(*gdrivetest.File) {}) // (listed after its file)
	e.srv.PageSize = 1
	e.sync()
	var it *store.Item
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { it, err = tx.Get(root, c); return })
	if it == nil || !it.Pinned {
		t.Fatalf("%+v: not pinned", it)
	}
	var q []store.Transfer
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { q, err = tx.Transfers(store.KindDownload); return })
	if !slices.ContainsFunc(q, func(tr store.Transfer) bool { return tr.ItemID == c }) {
		t.Fatalf("%+v: not downloaded", q)
	}
}
