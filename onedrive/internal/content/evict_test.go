package content

import (
	"bytes"
	"context"
	"io"
	"sync"
	"testing"
	"time"

	"sell-onedrive/internal/remote"
	"sell-onedrive/internal/store"
)

// gated holds the first download at its first byte until open is closed.
type gated struct {
	remote.Drive
	once    sync.Once
	started chan struct{}
	open    chan struct{}
}

type gatedBody struct {
	io.ReadCloser
	g *gated
}

func (g *gated) Open(ctx context.Context, r remote.Ref, from, to int64) (*remote.Body, error) {
	b, err := g.Drive.Open(ctx, r, from, to)
	if err == nil {
		g.once.Do(func() { b.ReadCloser = &gatedBody{b.ReadCloser, g} })
	}
	return b, err
}

func (b *gatedBody) Read(p []byte) (int, error) {
	select {
	case <-b.g.started:
	default:
		close(b.g.started)
	}
	<-b.g.open
	return b.ReadCloser.Read(p)
}

func gate(e *env) *gated {
	g := &gated{Drive: e.g, started: make(chan struct{}), open: make(chan struct{})}
	e.c.g = g
	return g
}

// Real OneDrive, 2026-12-20: the cache dropped (over its limit, "free up space") while a block came in, the
// file downloaded again by another read — the first download went into the dropped file but was recorded in
// the new one: a hole of zeros, read as the file's content.
func TestDroppedWhileDownloadingLeavesNoHole(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1}, 4*bs)
	g := gate(e)
	it := e.item(t)
	got := make(chan []byte, 1)
	go func() {
		p := make([]byte, bs)
		n, _ := e.c.ReadAt(ctx, it, p, 0)
		got <- p[:n]
	}()
	<-g.started
	if err := e.c.Free(ctx, it); err != nil {
		t.Fatal(err)
	}
	if b := e.read(t, bs, bs); !bytes.Equal(b, e.data[bs:2*bs]) {
		t.Fatalf("block 1: %v", b)
	}
	close(g.open)
	if b := <-got; !bytes.Equal(b, e.data[:bs]) {
		t.Errorf("the read under way: %v", b)
	}
	if b := e.read(t, 0, 4*bs); !bytes.Equal(b, e.data) {
		t.Errorf("read after: %v", b)
	}
}

// Hydrate comes before a change here, which uploads the whole file: nothing may be missing when it returns.
func TestDroppedWhileHydratingIsFetchedAgain(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1, MaxRun: 1}, 4*bs)
	g := gate(e)
	it := e.item(t)
	done := make(chan error, 1)
	go func() { done <- e.c.Hydrate(ctx, it) }()
	<-g.started
	if err := e.c.Free(ctx, it); err != nil {
		t.Fatal(err)
	}
	close(g.open)
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	if n, _, _ := e.c.Cached(ctx, it); n != 4*bs {
		t.Fatalf("%d bytes here of %d", n, 4*bs)
	}
	if b := e.read(t, 0, 4*bs); !bytes.Equal(b, e.data) {
		t.Fatalf("%v", b)
	}
}

// GC leaves alone a file whose blocks are coming in, and one just read is not its first choice.
func TestGCSparesWhatIsBeingRead(t *testing.T) {
	e := setup(t, Options{ReadAhead: -1, MaxRun: 1}, 4*bs)
	g := gate(e)
	it := e.item(t)
	done := make(chan error, 1)
	go func() { done <- e.c.Hydrate(ctx, it) }()
	<-g.started
	if freed, err := e.c.GC(ctx, 1, 0, nil); err != nil || freed != 0 {
		t.Fatalf("freed %d %v", freed, err)
	}
	close(g.open)
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	e.c.Wait()
	at := time.Now()
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		if err := tx.TouchCache(it.DriveID, it.ID, at); err != nil {
			return err
		}
		rec, err := tx.GetCache(it.DriveID, it.ID)
		if err != nil {
			return err
		}
		return tx.PutCache(rec) // (another block came in)
	})
	var ents []store.CacheEntry
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { ents, err = tx.CacheEntries(); return })
	if len(ents) != 1 || !ents[0].ATime.Equal(at) {
		t.Fatalf("the last read is forgotten: %+v", ents)
	}
}
