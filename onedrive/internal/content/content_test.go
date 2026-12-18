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
	e.read(t, 0, 3*bs)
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
