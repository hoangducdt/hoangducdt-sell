package content

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"sell-onedrive/internal/delta"
	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/graphtest"
	"sell-onedrive/internal/store"
)

var ctx = context.Background()

type tok struct{}

func (tok) Token(context.Context) (string, error) { return "access-x", nil }
func (tok) Invalidate(string)                     {}

type env struct {
	srv  *graphtest.Server
	d    *graphtest.Drive
	st   *store.Store
	g    *graph.Client
	c    *Cache
	data []byte
	id   string // normalised
	raw  string // as the fake drive spells it
}

const bs = 16

func setup(t *testing.T, o Options, size int) *env {
	t.Helper()
	srv := graphtest.New(t)
	d := srv.NewDrive("0A1B2C3D4E5F6071")
	data := make([]byte, size)
	for i := range data {
		data[i] = byte(i*7 + i/bs)
	}
	id := d.AddFile(d.RootID, "big.bin", string(data))
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	g := graph.New(graph.Options{BaseURL: srv.GraphURL(), Token: tok{}, NetRetries: -1})
	if _, err := (&delta.Syncer{G: g, S: st}).Sync(ctx); err != nil {
		t.Fatal(err)
	}
	if o.BlockSize == 0 {
		o.BlockSize = bs
	}
	c, err := New(filepath.Join(t.TempDir(), "cache"), st, g, o)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(c.Close)
	return &env{srv: srv, d: d, st: st, g: g, c: c, data: data, id: graph.NormalizeItemID(id), raw: id}
}

func (e *env) item(t *testing.T) *store.Item {
	t.Helper()
	var it *store.Item
	_ = e.st.Update(ctx, func(tx *store.Tx) (err error) { it, err = tx.Get("0a1b2c3d4e5f6071", e.id); return })
	if it == nil {
		t.Fatal("no item")
	}
	return it
}

func (e *env) read(t *testing.T, off, n int) []byte {
	t.Helper()
	p := make([]byte, n)
	got, err := e.c.ReadAt(ctx, e.item(t), p, int64(off))
	if err != nil && !errors.Is(err, io.EOF) {
		t.Fatal(err)
	}
	return p[:got]
}

func TestReadsOnlyTheBlocksItNeeds(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 10*bs+5)
	if got := e.read(t, 3*bs+5, 20); !bytes.Equal(got, e.data[3*bs+5:3*bs+25]) {
		t.Fatal("wrong bytes")
	}
	if s := e.srv.Served(); s != 2*bs { // blocks 3 and 4, one request
		t.Fatalf("served %d bytes, want %d", s, 2*bs)
	}
	e.read(t, 3*bs, bs) // cached: nothing more
	if s := e.srv.Served(); s != 2*bs {
		t.Fatalf("a cached block was downloaded again (%d)", s)
	}
	if n, full, _ := e.c.Cached(ctx, e.item(t)); n != 2*bs || full {
		t.Fatalf("cached %d %v", n, full)
	}
	if e.item(t).Content != store.Online {
		t.Fatal("a partly cached file is not available offline")
	}
	if fi, _ := os.Stat(e.c.Path(e.item(t).DriveID, e.id)); fi.Mode().Perm() != 0o600 {
		t.Fatalf("cache file mode %v", fi.Mode())
	}
	if e.srv.AuthLeaks() != 0 {
		t.Fatal("the bearer token followed the redirect to the download host")
	}
}

func TestWholeFileVerifiedAndAvailable(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 5*bs+3)
	if got := e.read(t, 0, 1000); !bytes.Equal(got, e.data) {
		t.Fatal("wrong content")
	}
	e.c.Wait()
	if n, full, _ := e.c.Cached(ctx, e.item(t)); n != int64(len(e.data)) || !full {
		t.Fatalf("cached %d, verified %v", n, full)
	}
	if e.item(t).Content != store.Available {
		t.Fatal("a whole, checked file is available")
	}
	if got := e.read(t, len(e.data), 10); len(got) != 0 {
		t.Fatal("read past the end")
	}
}

func TestReadAhead(t *testing.T) {
	e := setup(t, Options{ReadAhead: 2}, 10*bs)
	e.read(t, 0, 4)
	e.c.Wait()
	if n, _, _ := e.c.Cached(ctx, e.item(t)); n != 3*bs {
		t.Fatalf("cached %d, want the block read + 2 ahead", n)
	}
}

func TestConcurrentReadsOneDownload(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 8*bs)
	var wg sync.WaitGroup
	for range 10 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			p := make([]byte, 2*bs)
			if _, err := e.c.ReadAt(ctx, e.item(t), p, 2*bs); err != nil || !bytes.Equal(p, e.data[2*bs:4*bs]) {
				t.Error("bad concurrent read", err)
			}
		}()
	}
	wg.Wait()
	if s := e.srv.Served(); s != 2*bs {
		t.Fatalf("served %d: the same blocks were downloaded more than once", s)
	}
}

func TestCorruptDownloadDropped(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 3*bs)
	// the store believes in a hash the content does not have
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		it, _ := tx.Get("0a1b2c3d4e5f6071", e.id)
		it.QuickXor = "AAAAAAAAAAAAAAAAAAAAAAAAAAA="
		return tx.Put(it)
	})
	// (the read itself may see the file go under it: downloaded again, then ErrCorrupt — either is right)
	if _, err := e.c.ReadAt(ctx, e.item(t), make([]byte, 3*bs), 0); err != nil && !errors.Is(err, ErrCorrupt) && !errors.Is(err, io.EOF) {
		t.Fatal(err)
	}
	e.c.Wait()
	if n, full, _ := e.c.Cached(ctx, e.item(t)); n != 0 || full {
		t.Fatalf("a cache that fails the hash must go: %d %v", n, full)
	}
	if _, err := os.Stat(e.c.Path("0a1b2c3d4e5f6071", e.id)); !os.IsNotExist(err) {
		t.Fatal("cache file left")
	}
	if e.item(t).Content != store.Online {
		t.Fatal("not available")
	}
}

// CI: a read whose download completed the file opened it after the hash check had dropped it — "open …:
// no such file or directory". The drop is made to land there: the read downloads again and returns the data.
func TestFileDroppedBetweenDownloadAndOpen(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 2*bs)
	dropped := false
	e.c.afterEnsure = func() {
		if !dropped {
			dropped = true
			e.c.Wait()
			if err := e.c.Free(ctx, e.item(t)); err != nil {
				t.Fatal(err)
			}
		}
	}
	if got := e.read(t, 0, 2*bs); !bytes.Equal(got, e.data[:2*bs]) {
		t.Fatal("wrong data after the file was dropped under the read")
	}
	// dropped every time: the content's own error, not the cache file's path
	e.c.afterEnsure = func() { e.c.Wait(); _ = e.c.Free(ctx, e.item(t)) }
	if _, err := e.c.ReadAt(ctx, e.item(t), make([]byte, bs), 0); !errors.Is(err, ErrCorrupt) {
		t.Fatalf("got %v", err)
	}
}

func TestNewContentInCloudStartsOver(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 2*bs)
	e.read(t, 0, 2*bs)
	e.c.Wait()
	e.d.Write(e.raw, strings.Repeat("n", 3*bs))
	if _, err := (&delta.Syncer{G: e.g, S: e.st}).Sync(ctx); err != nil {
		t.Fatal(err)
	}
	if got := e.read(t, 0, 100); string(got) != strings.Repeat("n", 3*bs) {
		t.Fatalf("old content served after a change in the cloud: %q", got)
	}
}

// A version restored on OneDrive: other bytes, same size, same cTag — the cached copy must not be served.
func TestRestoredVersionStartsOver(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 2*bs)
	e.read(t, 0, 2*bs)
	e.c.Wait()
	e.d.RestoreVersion(e.raw, strings.Repeat("v", 2*bs))
	if _, err := (&delta.Syncer{G: e.g, S: e.st}).Sync(ctx); err != nil {
		t.Fatal(err)
	}
	if got := e.read(t, 0, 2*bs); string(got) != strings.Repeat("v", 2*bs) {
		t.Fatalf("the old version served after a restore: %q", got)
	}
}

func TestServerIgnoringRange(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 4*bs+1)
	e.srv.IgnoreRange = true
	if got := e.read(t, 2*bs, 4); !bytes.Equal(got, e.data[2*bs:2*bs+4]) {
		t.Fatal("wrong bytes from a 200 answer")
	}
	e.c.Wait()
	if n, full, _ := e.c.Cached(ctx, e.item(t)); n != int64(len(e.data)) || !full {
		t.Fatalf("a whole-file answer is kept whole: %d %v", n, full)
	}
}

type down struct{}

func (down) RoundTrip(*http.Request) (*http.Response, error) {
	return nil, errors.New("dial tcp: connect: network is unreachable")
}

func TestOffline(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 4*bs)
	e.read(t, 0, bs) // block 0 is here
	off := graph.New(graph.Options{BaseURL: e.srv.GraphURL(), NetRetries: -1, HTTPClient: &http.Client{Transport: down{}}})
	c2, _ := New(e.c.dir, e.st, off, Options{BlockSize: bs, ReadAhead: -1})
	defer c2.Close()
	p := make([]byte, bs)
	if _, err := c2.ReadAt(ctx, e.item(t), p, 0); err != nil || !bytes.Equal(p, e.data[:bs]) {
		t.Fatalf("a cached block offline: %v", err)
	}
	if _, err := c2.ReadAt(ctx, e.item(t), p, 2*bs); !errors.Is(err, ErrOffline) {
		t.Fatalf("a missing block offline: %v", err)
	}
	// the failed blocks were released: they can be fetched once the network is back
	if got := e.read(t, 2*bs, bs); !bytes.Equal(got, e.data[2*bs:3*bs]) {
		t.Fatal("after offline")
	}
}

func TestCancelledReaderDoesNotFailOthers(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 4*bs)
	cctx, cancel := context.WithCancel(ctx)
	cancel()
	p := make([]byte, bs)
	if _, err := e.c.ReadAt(cctx, e.item(t), p, 0); !errors.Is(err, context.Canceled) {
		t.Fatalf("%v", err)
	}
	if got := e.read(t, 0, bs); !bytes.Equal(got, e.data[:bs]) {
		t.Fatal("the next reader must still get the block")
	}
}

func TestFree(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 2*bs)
	e.read(t, 0, 2*bs)
	e.c.Wait()
	if err := e.c.Free(ctx, e.item(t)); err != nil {
		t.Fatal(err)
	}
	if n, _, _ := e.c.Cached(ctx, e.item(t)); n != 0 || e.item(t).Content != store.Online {
		t.Fatal("not freed")
	}
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		it, _ := tx.Get("0a1b2c3d4e5f6071", e.id)
		it.Dirty = true
		return tx.Put(it)
	})
	if err := e.c.Free(ctx, e.item(t)); err == nil {
		t.Fatal("a file with local changes must never be freed")
	}
}

func TestGCLeastRecentlyReadFirst(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 4*bs)
	ids, raws := map[string]string{}, map[string]string{}
	for _, name := range []string{"old.bin", "mid.bin", "new.bin", "pinned.bin", "dirty.bin"} {
		raws[name] = e.d.AddFile(e.d.RootID, name, strings.Repeat("x", 4*bs))
		ids[name] = graph.NormalizeItemID(raws[name])
	}
	if _, err := (&delta.Syncer{G: e.g, S: e.st}).Sync(ctx); err != nil {
		t.Fatal(err)
	}
	get := func(name string) *store.Item {
		var it *store.Item
		_ = e.st.View(ctx, func(tx *store.Tx) (err error) { it, err = tx.Get("0a1b2c3d4e5f6071", ids[name]); return })
		return it
	}
	at := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	for i, name := range []string{"old.bin", "mid.bin", "new.bin", "pinned.bin", "dirty.bin"} {
		p := make([]byte, 4*bs)
		if _, err := e.c.ReadAt(ctx, get(name), p, 0); err != nil {
			t.Fatal(err)
		}
		e.c.Wait()
		_ = e.st.Update(ctx, func(tx *store.Tx) error {
			return tx.TouchCache("0a1b2c3d4e5f6071", ids[name], at.Add(time.Duration(i)*time.Hour))
		})
	}
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		p := get("pinned.bin")
		p.Pinned = true
		_ = tx.Put(p)
		d := get("dirty.bin")
		d.Dirty = true
		return tx.Put(d)
	})
	// 5 files of 64 bytes, pinned and dirty (never freed) outside the limit: 192 counted. They counted before:
	// with more pinned than the limit every other file was freed at each round (real OneDrive, 2026-12-21)
	if freed, err := e.c.GC(ctx, 200, time.Hour, nil); err != nil || freed != 0 {
		t.Fatalf("under the limit: freed %d %v", freed, err)
	}
	// limit 80 → down to 72: old and mid go (192 → 64)
	freed, err := e.c.GC(ctx, 80, time.Hour, nil)
	if err != nil || freed != 2*4*bs {
		t.Fatalf("freed %d %v", freed, err)
	}
	for name, want := range map[string]bool{"old.bin": false, "mid.bin": false, "new.bin": true, "pinned.bin": true, "dirty.bin": true} {
		if n, _, _ := e.c.Cached(ctx, get(name)); (n > 0) != want {
			t.Errorf("%s cached %d, want kept=%v", name, n, want)
		}
	}
	// gone from the cloud: kept for keepGone, then dropped
	e.d.Delete(raws["new.bin"])
	if _, err := (&delta.Syncer{G: e.g, S: e.st}).Sync(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := e.c.GC(ctx, 0, time.Hour, nil); err != nil {
		t.Fatal(err)
	}
	gone := 0
	var ents0 []store.CacheEntry
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { ents0, err = tx.CacheEntries(); return })
	for _, en := range ents0 {
		if !en.HasItem && !en.Gone.IsZero() {
			gone++
		}
	}
	if gone != 1 {
		t.Fatalf("the cache of the deleted file is kept (marked gone): %d", gone)
	}
	if _, err := e.c.GC(ctx, 0, -time.Second, nil); err != nil { // "an hour later"
		t.Fatal(err)
	}
	var ents []store.CacheEntry
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { ents, err = tx.CacheEntries(); return })
	for _, en := range ents {
		if !en.HasItem {
			t.Fatalf("the cache of a deleted file outlived keepGone: %+v", en)
		}
	}
}

// A cache file recorded before the content key (by cTag) is still the item's: kept, its record brought up
// to date — an update does not throw the whole cache away (pinned files downloaded again).
func TestOldCacheRecordKept(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 2*bs)
	e.read(t, 0, 2*bs)
	e.c.Wait()
	it := e.item(t)
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		rec, _ := tx.GetCache(it.DriveID, it.ID)
		rec.CTag = it.CTag
		return tx.PutCache(rec)
	})
	before := len(e.srv.Requests())
	if got := e.read(t, 0, 2*bs); string(got) != string(e.data) {
		t.Fatal("content")
	}
	if n := len(e.srv.Requests()) - before; n != 0 {
		t.Fatalf("%d requests: downloaded again", n)
	}
	_ = e.st.View(ctx, func(tx *store.Tx) error {
		if rec, _ := tx.GetCache(it.DriveID, it.ID); rec == nil || rec.CTag != key(it) {
			t.Fatalf("record %+v", rec)
		}
		return nil
	})
}

// A long file comes in runs of MaxRun blocks, each kept once it is in: a connection that breaks midway
// loses at most the run under way, and the next try fetches only what is missing (6.159.13 — one Range
// for a whole 6.7 GB file lost everything and began again from 0, forever).
func TestHydrateKeepsRunsBeforeABreak(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1, MaxRun: 2}, 10*bs)
	e.srv.CutAfter = 5 * bs // runs 0–1, 2–3 come whole; 4–5 breaks
	if err := e.c.Hydrate(ctx, e.item(t)); err == nil {
		t.Fatal("a broken connection must fail the hydrate")
	}
	e.c.Wait()
	if n, _, _ := e.c.Cached(ctx, e.item(t)); n != 4*bs {
		t.Fatalf("kept %d bytes before the break, want %d", n, 4*bs)
	}
	e.srv.CutAfter = 0
	before := e.srv.Served()
	if err := e.c.Hydrate(ctx, e.item(t)); err != nil {
		t.Fatal(err)
	}
	e.c.Wait()
	if got := e.srv.Served() - before; got != 6*bs {
		t.Fatalf("the next try fetched %d bytes, want only the missing %d", got, 6*bs)
	}
	if _, full, _ := e.c.Cached(ctx, e.item(t)); !full {
		t.Fatal("not whole and checked after the second try")
	}
}

// A body that stops coming (a dead connection) fails after StallTimeout without a byte, not after the
// kernel gives up on the connection (6.159.13: everything hung behind one dead HTTP/2 connection).
func TestStalledDownloadGivesUp(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1, StallTimeout: 200 * time.Millisecond}, 4*bs)
	e.srv.StallAfter = bs + 3
	done := make(chan error, 1)
	go func() { done <- e.c.Hydrate(ctx, e.item(t)) }()
	select {
	case err := <-done:
		if err == nil {
			t.Fatal("a stalled body must fail")
		}
		if errors.Is(err, ErrOffline) || strings.Contains(err.Error(), "offline") {
			t.Fatalf("a stalled connection is not 'offline': %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("a stalled download never gave up")
	}
	e.srv.StallAfter = 0
	if err := e.c.Hydrate(ctx, e.item(t)); err != nil {
		t.Fatalf("after the stall: %v", err)
	}
}

// A connection that breaks mid-body is a broken connection (tried again), not "offline" (6.159.13).
func TestBrokenBodyIsNotOffline(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 4*bs)
	e.srv.CutAfter = bs + 3
	err := e.c.Hydrate(ctx, e.item(t))
	if err == nil || errors.Is(err, ErrOffline) || !errors.Is(err, ErrBroken) {
		t.Fatalf("got %v, want ErrBroken", err)
	}
}

// HydrateProgress tells how many bytes came in as they come (6.159.13: a 6 GB file showed 0 % for an hour).
func TestHydrateProgress(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1, MaxRun: 2}, 10*bs+3)
	e.read(t, 0, bs) // block 0 here already: not counted again
	var mu sync.Mutex
	var got, calls int64
	if err := e.c.HydrateProgress(ctx, e.item(t), func(n int64) { mu.Lock(); got += n; calls++; mu.Unlock() }); err != nil {
		t.Fatal(err)
	}
	if got != 9*bs+3 || calls < 5 {
		t.Fatalf("reported %d bytes in %d calls, want %d in ≥ 5", got, calls, 9*bs+3)
	}
}

// audit 6.160.8 R1-06: the contents opened in another folder (their disk gone, the drive given another one)
// while the database still says which blocks are there: those were taken as read, from a file not there —
// a broken file, then ErrCorrupt. Records of another folder's contents are dropped; the same folder's kept.
func TestCacheRecordsOfAnotherFolderAreDropped(t *testing.T) {
	e := setup(t, Options{}, 5*bs+3)
	if got := e.read(t, 0, len(e.data)); string(got) != string(e.data) {
		t.Fatal("first read")
	}
	c2, err := New(filepath.Join(t.TempDir(), "elsewhere"), e.st, e.g, Options{BlockSize: bs})
	if err != nil {
		t.Fatal(err)
	}
	defer c2.Close()
	p := make([]byte, len(e.data))
	n, err := c2.ReadAt(ctx, e.item(t), p, 0)
	if (err != nil && !errors.Is(err, io.EOF)) || string(p[:n]) != string(e.data) {
		t.Fatalf("read in the new folder: %d %v", n, err)
	}
	var left int
	_ = e.st.View(ctx, func(tx *store.Tx) error { ents, err := tx.CacheEntries(); left = len(ents); return err })
	if left != 1 {
		t.Fatalf("%d records", left)
	}
}
