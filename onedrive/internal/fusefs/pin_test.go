package fusefs

import (
	"errors"
	"os"
	"path/filepath"
	"syscall"
	"testing"

	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/queue"
)

func (e *env) runQueue(t *testing.T) queue.Stats {
	t.Helper()
	g := graph.New(graph.Options{BaseURL: e.srv.GraphURL(), NetRetries: -1})
	st, err := (&queue.Runner{G: g, S: e.st, C: e.f.C, Writing: e.f.Writing, OnChange: e.f.Invalidate}).Run(ctx)
	if err != nil {
		t.Fatal(err)
	}
	e.f.C.Wait()
	return st
}

func setx(t *testing.T, p, attr, v string) error {
	t.Helper()
	err := syscall.Setxattr(p, attr, []byte(v), 0)
	for i := 0; errors.Is(err, syscall.EINTR) && i < 20; i++ { // (interrupted: asked again — F9)
		err = syscall.Setxattr(p, attr, []byte(v), 0)
	}
	return err
}

func TestPinFreeUnpin(t *testing.T) {
	e := setup(t)
	docs := filepath.Join(e.mnt, "Docs")
	if err := setx(t, docs, XattrPinned, "1"); err != nil {
		t.Fatal(err)
	}
	if got := xattr(t, docs, XattrState); got != "pinned" {
		t.Fatalf("folder state %q", got)
	}
	if st := e.runQueue(t); st.Downloaded != 1 {
		t.Fatalf("%+v: the pinned folder's file is downloaded", st)
	}
	a := filepath.Join(docs, "a.txt")
	if got := xattr(t, a, XattrState); got != "pinned" {
		t.Fatalf("file state %q", got)
	}
	// a new cloud file in a pinned folder is pinned and downloaded too
	e.d.AddFile(e.ids["Docs"], "later.txt", "later")
	e.sync()
	if st := e.runQueue(t); st.Downloaded != 1 {
		t.Fatalf("%+v", st)
	}
	if got := xattr(t, filepath.Join(docs, "later.txt"), XattrState); got != "pinned" {
		t.Fatalf("new file in a pinned folder: %q", got)
	}
	// free up space: only in the cloud, unpinned, nothing used here
	if err := setx(t, docs, XattrState, "online"); err != nil {
		t.Fatal(err)
	}
	if got := xattr(t, a, XattrState); got != "online" {
		t.Fatalf("after free: %q", got)
	}
	if st := statT(t, a); st.Blocks != 0 {
		t.Fatalf("%d blocks still used", st.Blocks)
	}
	if got := xattr(t, a, XattrPinned); got != "0" {
		t.Fatal("freeing unpins")
	}
	if b, _ := os.ReadFile(a); string(b) != "hello from the cloud" {
		t.Fatal("a freed file still reads (downloaded again)")
	}
	// a file changed here is never freed
	if err := os.WriteFile(a, []byte("mine"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := setx(t, a, XattrState, "online"); !errors.Is(err, syscall.EBUSY) {
		t.Fatalf("free of a changed file: %v", err)
	}
	if b, _ := os.ReadFile(a); string(b) != "mine" {
		t.Fatal("the change was lost")
	}
	if err := setx(t, a, XattrPinned, "maybe"); !errors.Is(err, syscall.EINVAL) {
		t.Fatalf("bad value: %v", err)
	}
	if err := setx(t, a, "user.other", "x"); !errors.Is(err, syscall.ENOTSUP) {
		t.Fatalf("other attribute: %v", err)
	}
	// pinning a shared folder's link pins what is in it
	if err := setx(t, filepath.Join(e.mnt, "Team"), XattrPinned, "1"); err != nil {
		t.Fatal(err)
	}
	e.runQueue(t)
	if got := xattr(t, filepath.Join(e.mnt, "Team", "plan.md"), XattrState); got != "pinned" {
		t.Fatalf("shared file: %q", got)
	}
}

func statT(t *testing.T, p string) *syscall.Stat_t {
	t.Helper()
	var st syscall.Stat_t
	if err := syscall.Stat(p, &st); err != nil {
		t.Fatal(err)
	}
	return &st
}

// Freeing a file that was read (its pages in the kernel's cache) drops those pages too: the next read
// comes back through the mount and downloads again — not the old copy from memory.
func TestFreeDropsKernelPages(t *testing.T) {
	e := setup(t)
	a := filepath.Join(e.mnt, "Docs", "a.txt")
	if b, err := os.ReadFile(a); err != nil || string(b) != "hello from the cloud" {
		t.Fatalf("%q %v", b, err)
	}
	e.f.C.Wait() // (the block is recorded once its download finishes)
	if got := xattr(t, a, XattrState); got != "available" {
		t.Fatalf("after reading: %q", got)
	}
	// the kernel looks the name up again while it still holds the inode (its entry expired, or the cloud
	// changed the folder): go-fuse keeps its node and drops the one Lookup made — known() must give the
	// node the kernel knows, or every notification for the file is lost (ENOENT)
	docs := e.f.root.GetChild("Docs")
	if docs == nil {
		t.Fatal("Docs not looked up")
	}
	held, err := os.Open(a) // (an app has it open: the kernel keeps the inode)
	if err != nil {
		t.Fatal(err)
	}
	defer held.Close()
	if errno := docs.NotifyEntry("a.txt"); errno != 0 {
		t.Fatalf("NotifyEntry: %v", errno)
	}
	statT(t, a)
	used := docs.GetChild("a.txt")
	if used == nil || e.f.known(used.StableAttr().Ino) != used {
		t.Fatal("known() gives a node the kernel never saw")
	}
	if err := setx(t, a, XattrState, "online"); err != nil {
		t.Fatal(err)
	}
	served := e.srv.Served()
	if b, _ := os.ReadFile(a); string(b) != "hello from the cloud" {
		t.Fatalf("read after free: %q", b)
	}
	if e.srv.Served() == served {
		t.Fatal("the read after free came from the kernel's cache, not downloaded again")
	}
}
