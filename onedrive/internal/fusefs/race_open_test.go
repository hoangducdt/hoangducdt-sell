package fusefs

import (
	"os"
	"path/filepath"
	"sync"
	"syscall"
	"testing"

	"github.com/hanwen/go-fuse/v2/fs"
)

// the first open of a file emptied in the cloud, held between its change being written down and its writer
// (the window of audit 6.160.8.10 F1 / F2); release lets it go on
func holdFirstOpen(e *env) (held <-chan struct{}, release func()) {
	h, r := make(chan struct{}), make(chan struct{})
	var once sync.Once
	hook := func() {
		first := false
		once.Do(func() { first = true })
		if first {
			close(h)
			<-r
		}
	}
	e.f.beforeWriter.Store(&hook)
	return h, func() { close(r) }
}

func emptiedInTheCloud(t *testing.T, e *env) string {
	t.Helper()
	p := filepath.Join(e.mnt, "Docs", "a.txt")
	if b, err := os.ReadFile(p); err != nil || string(b) != "hello from the cloud" {
		t.Fatalf("%q %v", b, err)
	}
	e.d.Write(e.ids["a.txt"], "")
	e.sync()
	return p
}

// the node of a.txt, opened for writing straight (not through the kernel: a FUSE request held in the hook
// would hold the kernel's other requests on the file)
func aNode(t *testing.T, e *env) *node {
	t.Helper()
	held, err := os.Open(filepath.Join(e.mnt, "Docs", "a.txt")) // (open: the kernel keeps the inode, go-fuse its node)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { held.Close() })
	docs := e.f.root.GetChild("Docs")
	if docs == nil || docs.GetChild("a.txt") == nil {
		t.Fatal("not looked up")
	}
	n, ok := docs.GetChild("a.txt").Operations().(*node)
	if !ok {
		t.Fatal("no node")
	}
	return n
}

func openW(t *testing.T, n *node) fs.FileHandle {
	t.Helper()
	h, _, errno := n.Open(ctx, syscall.O_WRONLY)
	if errno != 0 {
		t.Fatal(errno)
	}
	return h
}

func (e *env) cached(t *testing.T) string {
	t.Helper()
	it := e.byPath(t, filepath.Join(e.mnt, "Docs", "a.txt"))
	b, _ := os.ReadFile(e.f.C.Path(it.DriveID, it.ID))
	return string(b)
}

// audit 6.160.8.10 F1: two first opens of an emptied file: A (nothing changed here yet) wrote its change down,
// B (seeing it changed) registered the writer first, not cutting; A then saw a writer and did not cut — the
// old tail went to the cloud.
func TestTwoFirstOpensOfAnEmptiedFileSendOnlyNewBytes(t *testing.T) {
	e := setup(t)
	emptiedInTheCloud(t, e)
	n := aNode(t, e)
	held, release := holdFirstOpen(e)
	a := make(chan fs.FileHandle, 1)
	go func() { a <- openW(t, n) }()
	<-held
	hb := openW(t, n)
	release()
	ha := <-a
	if _, errno := n.Write(ctx, hb, []byte("ab"), 0); errno != 0 {
		t.Fatal(errno)
	}
	n.Release(ctx, hb)
	n.Release(ctx, ha)
	if got := e.cached(t); got != "ab" {
		t.Fatalf("%q here: the old tail kept", got)
	}
	e.runQueue(t)
	if s, _ := e.d.Content(e.ids["a.txt"]); s != "ab" {
		t.Fatalf("the cloud got %q: the old tail was sent", s)
	}
}

// audit 6.160.8.10 F2: the queue ran between an open's change written down and its writer: not seen as being
// written, the file read whole — the old contents sent, kept in the cloud while this copy is empty.
func TestQueueWaitsForAnOpenBeingPrepared(t *testing.T) {
	e := setup(t)
	emptiedInTheCloud(t, e)
	n := aNode(t, e)
	held, release := holdFirstOpen(e)
	a := make(chan fs.FileHandle, 1)
	go func() { a <- openW(t, n) }()
	<-held
	e.runQueue(t)
	sent, _ := e.d.Content(e.ids["a.txt"])
	release()
	n.Release(ctx, <-a)
	if sent != "" {
		t.Fatalf("the cloud got %q while the open was being prepared", sent)
	}
	e.runQueue(t)
	if s, _ := e.d.Content(e.ids["a.txt"]); s != "" {
		t.Fatalf("the cloud got %q: the old contents", s)
	}
	if got := e.cached(t); got != "" {
		t.Fatalf("%q here", got)
	}
}
