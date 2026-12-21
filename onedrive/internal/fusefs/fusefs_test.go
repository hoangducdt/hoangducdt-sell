package fusefs

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"syscall"
	"testing"
	"time"

	"github.com/hanwen/go-fuse/v2/fs"

	"sell-onedrive/internal/content"
	"sell-onedrive/internal/delta"
	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/graphtest"
	"sell-onedrive/internal/store"
)

var ctx = context.Background()

type env struct {
	srv  *graphtest.Server
	d    *graphtest.Drive
	st   *store.Store
	y    *delta.Syncer
	f    *FS
	mnt  string
	ids  map[string]string // name → raw ID
	sync func()
}

func canMount(t *testing.T) {
	t.Helper()
	if _, err := exec.LookPath("fusermount3"); err != nil {
		t.Skip("no fusermount3: FUSE tests skipped")
	}
	f, err := os.OpenFile("/dev/fuse", os.O_RDWR, 0)
	if err != nil {
		t.Skip("no usable /dev/fuse: FUSE tests skipped (" + err.Error() + ")")
	}
	f.Close()
}

func setup(t *testing.T) *env {
	t.Helper()
	canMount(t)
	srv := graphtest.New(t)
	d := srv.NewDrive("0A1B2C3D4E5F6071")
	ids := map[string]string{}
	docs := d.AddFolder(d.RootID, "Docs")
	ids["Docs"] = docs
	ids["a.txt"] = d.AddFile(docs, "a.txt", "hello from the cloud")
	ids["big.bin"] = d.AddFile(d.RootID, "big.bin", strings.Repeat("0123456789abcdef", 4096)) // 64 KiB
	other := srv.NewDrive("00ffee0011223344")
	shared := other.AddFolder(other.RootID, "Team")
	other.AddFile(shared, "plan.md", "# plan")
	d.AddShared(d.RootID, "Team", other, shared)

	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	g := graph.New(graph.Options{BaseURL: srv.GraphURL(), NetRetries: -1})
	c, err := content.New(filepath.Join(t.TempDir(), "cache"), st, g, content.Options{BlockSize: 4096, ReadAhead: -1})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(c.Close)
	f := &FS{S: st, C: c, Quota: func() (int64, int64) { return 1 << 40, 1 << 30 }}
	y := &delta.Syncer{G: g, S: st, OnCommit: f.Invalidate}
	mnt := t.TempDir()
	server, err := fs.Mount(mnt, f.Root(), Options("onedrive"))
	if err != nil {
		t.Skip("mount failed (no FUSE here?): " + err.Error())
	}
	t.Cleanup(func() { _ = server.Unmount() })
	e := &env{srv: srv, d: d, st: st, y: y, f: f, mnt: mnt, ids: ids}
	e.sync = func() {
		t.Helper()
		if _, err := y.Sync(ctx); err != nil {
			t.Fatal(err)
		}
	}
	e.sync()
	return e
}

func list(t *testing.T, dir string) []string {
	t.Helper()
	ents, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	var out []string
	for _, e := range ents {
		out = append(out, e.Name())
	}
	sort.Strings(out)
	return out
}

func ino(t *testing.T, p string) uint64 {
	t.Helper()
	var st syscall.Stat_t
	if err := syscall.Stat(p, &st); err != nil {
		t.Fatal(err)
	}
	return st.Ino
}

func xattr(t *testing.T, p, name string) string {
	t.Helper()
	buf := make([]byte, 64)
	n, err := syscall.Getxattr(p, name, buf)
	for i := 0; errors.Is(err, syscall.EINTR) && i < 20; i++ { // (a signal of the runtime: -race, many packages — F9)
		n, err = syscall.Getxattr(p, name, buf)
	}
	if err != nil {
		t.Fatalf("getxattr %s %s: %v", p, name, err)
	}
	return string(buf[:n])
}

func TestBrowseAndRead(t *testing.T) {
	e := setup(t)
	if got := list(t, e.mnt); strings.Join(got, ",") != "Docs,Team,big.bin" {
		t.Fatalf("root: %v", got)
	}
	if got := list(t, filepath.Join(e.mnt, "Team")); strings.Join(got, ",") != "plan.md" {
		t.Fatalf("shared folder: %v", got)
	}
	p := filepath.Join(e.mnt, "Docs", "a.txt")
	fi, err := os.Stat(p)
	if err != nil || fi.Size() != 20 || fi.IsDir() {
		t.Fatalf("stat %v %v", fi, err)
	}
	if st := fi.Sys().(*syscall.Stat_t); st.Blocks != 0 {
		t.Fatalf("nothing downloaded yet, %d blocks used", st.Blocks)
	}
	if xattr(t, p, XattrState) != "online" || xattr(t, p, XattrPinned) != "0" {
		t.Fatal("xattr before reading")
	}
	b, err := os.ReadFile(p)
	if err != nil || string(b) != "hello from the cloud" {
		t.Fatalf("read %q %v", b, err)
	}
	if b, _ := os.ReadFile(filepath.Join(e.mnt, "Team", "plan.md")); string(b) != "# plan" {
		t.Fatalf("shared file %q", b)
	}
	e.f.C.Wait()
	if got := xattr(t, p, XattrState); got != "available" {
		t.Fatalf("state after a full read: %q", got)
	}
	if _, err := os.Stat(filepath.Join(e.mnt, "nope")); !errors.Is(err, os.ErrNotExist) {
		t.Fatal(err)
	}
	var sfs syscall.Statfs_t
	if err := syscall.Statfs(e.mnt, &sfs); err != nil || uint64(sfs.Blocks)*uint64(sfs.Bsize) != 1<<40 {
		t.Fatalf("statfs %+v %v", sfs, err)
	}
}

func TestPartialReadOfBigFile(t *testing.T) {
	e := setup(t)
	p := filepath.Join(e.mnt, "big.bin")
	f, err := os.Open(p)
	if err != nil {
		t.Fatal(err)
	}
	buf := make([]byte, 16)
	if _, err := f.ReadAt(buf, 40000); err != nil || string(buf) != "0123456789abcdef" {
		t.Fatalf("%q %v", buf, err)
	}
	f.Close()
	if s := e.srv.Served(); s >= 64<<10 {
		t.Fatalf("reading 16 bytes downloaded %d bytes (the whole file?)", s)
	}
	if got := xattr(t, p, XattrState); got != "partial" {
		t.Fatalf("state %q", got)
	}
}

func TestInodesStableAndCloudChangesSeen(t *testing.T) {
	e := setup(t)
	p := filepath.Join(e.mnt, "Docs", "a.txt")
	before := ino(t, p)
	if b, _ := os.ReadFile(p); string(b) != "hello from the cloud" {
		t.Fatal("first read")
	}
	// renamed and changed in the cloud; the kernel cached the old name, attributes and pages
	e.d.Rename(e.ids["a.txt"], "b.txt")
	e.d.Write(e.ids["a.txt"], "new text")
	e.d.AddFile(e.ids["Docs"], "c.txt", "c")
	top := filepath.Join(e.mnt, "top.txt")
	if _, err := os.Stat(top); !errors.Is(err, os.ErrNotExist) { // the kernel now caches "no such file"
		t.Fatal(err)
	}
	e.d.AddFile(e.d.RootID, "top.txt", "t")
	e.sync()
	if _, err := os.Stat(top); err != nil {
		t.Fatalf("a new file at the top, after a cached miss: %v", err)
	}
	if _, err := os.Stat(p); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("old name still there: %v", err)
	}
	q := filepath.Join(e.mnt, "Docs", "b.txt")
	if ino(t, q) != before {
		t.Fatal("rename changed the inode")
	}
	deadline := time.Now().Add(2 * time.Second)
	for {
		b, err := os.ReadFile(q)
		if err == nil && string(b) == "new text" {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("still the old content: %q %v", b, err)
		}
		time.Sleep(20 * time.Millisecond)
	}
	if got := list(t, filepath.Join(e.mnt, "Docs")); strings.Join(got, ",") != "b.txt,c.txt" {
		t.Fatalf("%v", got)
	}
}

func TestOfflineReads(t *testing.T) {
	e := setup(t)
	p := filepath.Join(e.mnt, "Docs", "a.txt")
	if _, err := os.ReadFile(p); err != nil {
		t.Fatal(err)
	}
	e.f.C.Wait()
	e.srv.Close() // the network is gone
	if b, err := os.ReadFile(p); err != nil || string(b) != "hello from the cloud" {
		t.Fatalf("a downloaded file offline: %q %v", b, err)
	}
	if _, err := os.ReadFile(filepath.Join(e.mnt, "Team", "plan.md")); !errors.Is(err, syscall.EIO) {
		t.Fatalf("a file not here, offline: %v (want EIO)", err)
	}
	if got := list(t, e.mnt); len(got) != 3 {
		t.Fatal("listing works offline")
	}
}
