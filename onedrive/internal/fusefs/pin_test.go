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
	return syscall.Setxattr(p, attr, []byte(v), 0)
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
