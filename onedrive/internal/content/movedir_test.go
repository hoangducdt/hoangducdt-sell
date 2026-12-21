package content

import (
	"errors"
	"os"
	"path/filepath"
	"syscall"
	"testing"
)

// audit 6.159.10 F-R2-08: the contents move, once, from the old place under ~/.cache to their own: by a
// rename, or (another file system) a copy made whole beside the new place, then renamed — never a half.
func TestMoveDirOnce(t *testing.T) {
	for _, exdev := range []bool{false, true} {
		root := t.TempDir()
		from, to := filepath.Join(root, "cache", "onedrive"), filepath.Join(root, "state", "files")
		if err := os.MkdirAll(filepath.Join(from, "d1"), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(from, "d1", "local:1"), []byte("only here"), 0o600); err != nil {
			t.Fatal(err)
		}
		if exdev {
			renameDir = func(a, b string) error { return &os.LinkError{Op: "rename", Old: a, New: b, Err: syscall.EXDEV} }
		}
		err := MoveDir(from, to)
		renameDir = os.Rename
		if err != nil {
			t.Fatalf("exdev %v: %v", exdev, err)
		}
		if b, err := os.ReadFile(filepath.Join(to, "d1", "local:1")); err != nil || string(b) != "only here" {
			t.Fatalf("exdev %v: %q %v", exdev, b, err)
		}
		if _, err := os.Stat(from); !os.IsNotExist(err) {
			t.Fatalf("exdev %v: the old place stays: %v", exdev, err)
		}
		if err := MoveDir(from, to); err != nil { // (the next start: nothing to move)
			t.Fatal(err)
		}
	}
}

// (backup tools skip what holds a CACHEDIR.TAG: the contents are the cloud's, gigabytes of them)
func TestNewTagsTheDir(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "files")
	c, err := New(dir, nil, nil, Options{})
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	b, err := os.ReadFile(filepath.Join(dir, "CACHEDIR.TAG"))
	if err != nil || len(b) < 43 || string(b[:43]) != "Signature: 8a477f597d28d172789f06886806bc55" {
		t.Fatalf("%q %v", b, err)
	}
}

// audit 6.160.8.10 F8: the old contents removed after a copy (and a copy cut short) went through os.RemoveAll —
// through a disk mounted inside (the other drive's folder), its files gone too. Removed as place does: never
// through a mount, the old ones kept when there is one.
func TestMoveDirStopsAtAMountInside(t *testing.T) {
	dir := t.TempDir()
	from, to := filepath.Join(dir, "old"), filepath.Join(dir, "new")
	if err := os.MkdirAll(filepath.Join(from, "mnt"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(from, "mnt", "cloud.txt"), []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	renameDir = func(a, b string) error { return &os.LinkError{Op: "rename", Old: a, New: b, Err: syscall.EXDEV} }
	rt := removeTree
	removeTree = func(p string) error {
		if p == from {
			return errors.New("a disk mounted inside")
		}
		return rt(p)
	}
	defer func() { renameDir, removeTree = os.Rename, rt }()
	if err := MoveDir(from, to); err == nil {
		t.Fatal("removed through a mount")
	}
	if _, err := os.Stat(filepath.Join(from, "mnt", "cloud.txt")); err != nil {
		t.Fatalf("the file under the mount: %v", err)
	}
}
