package queue

import (
	"bytes"
	"context"
	"crypto/md5"
	"encoding/hex"
	"fmt"
	"hash"
	"io"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"sell-onedrive/internal/content"
	"sell-onedrive/internal/delta"
	"sell-onedrive/internal/limit"
	"sell-onedrive/internal/names"
	"sell-onedrive/internal/remote"
	"sell-onedrive/internal/store"
)

// memDrive is a drive that is not OneDrive: MD5, chunks of 256 KiB, IDs that mean nothing, no extras. The
// sync, the cache and the queue must work on it as they are (6.160.1).
type memDrive struct {
	remote.Drive // (what is not written here is not called)
	mu           sync.Mutex
	n            int
	items        map[string]*remote.Item
	data         map[string][]byte
	up           map[string]*memUpload
	expire       int // sessions that expire at their second chunk
	chunks       []int
	lim          *limit.Limiter
}

type memUpload struct {
	to  remote.Target
	buf []byte
}

type md5Hash struct{ hash.Hash }

func (h md5Hash) Text() string { return hex.EncodeToString(h.Sum(nil)) }

func newMem() *memDrive {
	return &memDrive{items: map[string]*remote.Item{"root": {DriveID: "d", ID: "root", Dir: true, Root: true}},
		data: map[string][]byte{}, up: map[string]*memUpload{}, lim: limit.New(0)}
}

func (m *memDrive) Limits() (*limit.Limiter, *limit.Limiter) { return m.lim, m.lim }
func (m *memDrive) NewHash() remote.Hasher                   { return md5Hash{md5.New()} }
func (m *memDrive) Names() remote.Names                      { return names.OneDrive{} }
func (m *memDrive) ChunkUnit() int64                         { return 256 << 10 }

func (m *memDrive) id() string { m.n++; return fmt.Sprintf("X%d", m.n) }

func (m *memDrive) put(id, parent, name string, b []byte, at time.Time) *remote.Item {
	s := md5.Sum(b)
	it := &remote.Item{DriveID: "d", ID: id, ParentDrive: "d", ParentID: parent, Name: name, Size: int64(len(b)), MTime: at,
		Hash: hex.EncodeToString(s[:]), CTag: "c" + m.id()}
	m.items[id], m.data[id] = it, bytes.Clone(b)
	return it
}

func (m *memDrive) Changes(context.Context, remote.Scope, string) (*remote.Page, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p := &remote.Page{Items: []remote.Item{*m.items["root"]}, Final: "next"}
	for id, it := range m.items {
		if id != "root" {
			p.Items = append(p.Items, *it)
		}
	}
	return p, nil
}

func (m *memDrive) Get(_ context.Context, r remote.Ref) (*remote.Item, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if it := m.items[r.ID]; it != nil {
		c := *it
		return &c, nil
	}
	return nil, remote.ErrNotFound
}

func (m *memDrive) Open(_ context.Context, r remote.Ref, from, to int64) (*remote.Body, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return &remote.Body{ReadCloser: io.NopCloser(bytes.NewReader(m.data[r.ID][from:to]))}, nil
}

func (m *memDrive) Mkdir(_ context.Context, parent remote.Ref, name string) (*remote.Item, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	it := &remote.Item{DriveID: "d", ID: m.id(), ParentDrive: "d", ParentID: parent.ID, Name: name, Dir: true}
	m.items[it.ID] = it
	return it, nil
}

func (m *memDrive) StartUpload(_ context.Context, t remote.Target) (string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	s := m.id()
	m.up[s] = &memUpload{to: t}
	return s, nil
}

func (m *memDrive) UploadChunk(_ context.Context, s string, b []byte, off, total int64) (*remote.Item, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	u := m.up[s]
	if off > 0 && m.expire > 0 {
		m.expire--
		return nil, remote.ErrSessionExpired
	}
	if off != int64(len(u.buf)) {
		return nil, remote.ErrOffset
	}
	m.chunks = append(m.chunks, len(b))
	u.buf = append(u.buf, b...)
	if int64(len(u.buf)) < total {
		return nil, nil
	}
	if id := u.to.Item.ID; id != "" {
		return m.put(id, m.items[id].ParentID, m.items[id].Name, u.buf, u.to.MTime), nil
	}
	return m.put(m.id(), u.to.Parent.ID, u.to.Name, u.buf, u.to.MTime), nil
}

func (m *memDrive) named(name string) (string, []byte) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for id, it := range m.items {
		if it.Name == name {
			return it.ParentID, m.data[id]
		}
	}
	return "", nil
}

func TestAnotherProvider(t *testing.T) {
	m := newMem()
	m.put("doc", "root", "doc.txt", []byte("from the cloud"), time.Unix(1700000000, 0))
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	c, err := content.New(filepath.Join(t.TempDir(), "cache"), st, m, content.Options{BlockSize: 4096, ReadAhead: -1})
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	e := &env{st: st, c: c, y: &delta.Syncer{G: m, S: st}}
	e.r = &Runner{G: m, S: st, C: c, Host: "h", ChunkSize: 300 << 10}
	get := func(id string) (it *store.Item) {
		_ = st.View(ctx, func(tx *store.Tx) (err error) { it, err = tx.Get("d", id); return })
		return it
	}
	e.sync(t)

	b := make([]byte, 64)
	n, err := c.ReadAt(ctx, get("doc"), b, 0)
	if (err != nil && err != io.EOF) || string(b[:n]) != "from the cloud" {
		t.Fatalf("read %q %v", b[:n], err)
	}
	c.Wait()
	if _, full, _ := c.Cached(ctx, get("doc")); !full || get("doc").Content != store.Available {
		t.Fatalf("checked against its MD5: %+v", get("doc"))
	}

	// a folder, a file in it in chunks of the drive's own unit — the first session expires on the way
	m.expire = 1
	dir := &store.Item{DriveID: "d", ID: store.NewLocalID(), ParentDrive: "d", ParentID: "root", Name: "Work", Dir: true, Scope: "me"}
	_ = st.Update(ctx, func(tx *store.Tx) error {
		_ = tx.Put(dir)
		return tx.Enqueue("d", dir.ID, store.KindMkdir)
	})
	data := big(600 << 10)
	e.write(t, &store.Item{DriveID: "d", ID: store.NewLocalID(), ParentDrive: "d", ParentID: dir.ID, Name: "big.bin", Scope: "me"}, data)
	if s := e.run(t); s.Created != 1 || s.Uploaded != 1 || s.Failed != 0 {
		t.Fatalf("%+v", s)
	}
	if parent, got := m.named("big.bin"); string(got) != data || m.items[parent] == nil || m.items[parent].Name != "Work" {
		t.Fatalf("%d bytes in %q", len(got), parent)
	}
	if fmt.Sprint(m.chunks) != fmt.Sprint([]int{256 << 10, 256 << 10, 256 << 10, 88 << 10}) {
		t.Fatalf("chunks %v", m.chunks)
	}

	// changed in both places: both kept
	e.write(t, get("doc"), "mine")
	m.mu.Lock()
	m.put("doc", "root", "doc.txt", []byte("theirs, newer"), time.Unix(1800000000, 0))
	m.mu.Unlock()
	if s := e.run(t); s.Conflicts != 1 || s.Uploaded != 1 {
		t.Fatalf("%+v", s)
	}
	if _, b := m.named("doc.txt"); string(b) != "theirs, newer" {
		t.Fatalf("overwritten: %q", b)
	}
	if _, b := m.named(ConflictName("doc.txt", "h", time.Now())); string(b) != "mine" {
		t.Fatalf("the change made here: %q", b)
	}
}
