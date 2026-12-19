package fusefs

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"testing"

	"sell-onedrive/internal/store"
)

const me = "0a1b2c3d4e5f6071"

func (e *env) byPath(t *testing.T, p string) *store.Item {
	t.Helper()
	ino := ino(t, p)
	var it *store.Item
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { it, err = tx.ByInode(ino); return })
	if it == nil {
		t.Fatalf("no item for %s", p)
	}
	return it
}

func (e *env) queued(t *testing.T, it *store.Item) []string {
	t.Helper()
	var out []string
	_ = e.st.View(ctx, func(tx *store.Tx) error {
		q, _ := tx.ItemTransfers(it.DriveID, it.ID)
		for _, tr := range q {
			out = append(out, tr.Kind)
		}
		return nil
	})
	return out
}

func TestCreateWriteRead(t *testing.T) {
	e := setup(t)
	p := filepath.Join(e.mnt, "Docs", "new.txt")
	if err := os.WriteFile(p, []byte("written here"), 0o644); err != nil {
		t.Fatal(err)
	}
	if b, err := os.ReadFile(p); err != nil || string(b) != "written here" {
		t.Fatalf("%q %v", b, err)
	}
	it := e.byPath(t, p)
	if !it.IsLocal() || !it.Dirty || it.Size != 12 || it.Content != store.Available {
		t.Fatalf("%+v", it)
	}
	if q := e.queued(t, it); strings.Join(q, ",") != "upload" {
		t.Fatalf("queue %v", q)
	}
	if got := xattr(t, p, XattrState); got != "dirty" {
		t.Fatalf("state %q", got)
	}
	// appending keeps what is there
	f, _ := os.OpenFile(p, os.O_APPEND|os.O_WRONLY, 0)
	_, _ = f.WriteString(" and more")
	f.Close()
	if b, _ := os.ReadFile(p); string(b) != "written here and more" {
		t.Fatalf("%q", b)
	}
	if it := e.byPath(t, p); it.Size != 21 {
		t.Fatalf("size not saved on close: %d", it.Size)
	}
}

func TestChangeCloudFileDownloadsItWholeFirst(t *testing.T) {
	e := setup(t)
	p := filepath.Join(e.mnt, "big.bin")
	f, err := os.OpenFile(p, os.O_RDWR, 0)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.WriteAt([]byte("XYZ"), 10); err != nil {
		t.Fatal(err)
	}
	f.Close()
	b, _ := os.ReadFile(p)
	want := []byte(strings.Repeat("0123456789abcdef", 4096))
	copy(want[10:], "XYZ")
	if string(b) != string(want) {
		t.Fatal("a change in the middle must keep the rest of the cloud file")
	}
	it := e.byPath(t, p)
	if !it.Dirty || it.IsLocal() || it.Size != 65536 {
		t.Fatalf("%+v", it)
	}
	// the cloud changes the file meanwhile: a conflict, the local change stays
	e.d.Write(e.ids["big.bin"], "cloud edit")
	e.sync()
	if b2, _ := os.ReadFile(p); string(b2) != string(want) {
		t.Fatal("a cloud change overwrote the local change")
	}
	if got := xattr(t, p, XattrState); got != "conflict" {
		t.Fatalf("state %q", got)
	}
}

func TestTruncate(t *testing.T) {
	e := setup(t)
	p := filepath.Join(e.mnt, "Docs", "a.txt")
	if err := os.Truncate(p, 5); err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(p); string(b) != "hello" {
		t.Fatalf("%q", b)
	}
	if err := os.WriteFile(p, []byte("new"), 0o644); err != nil { // O_TRUNC
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(p); string(b) != "new" {
		t.Fatalf("%q", b)
	}
	if it := e.byPath(t, p); it.Size != 3 || !it.Dirty {
		t.Fatalf("%+v", it)
	}
}

func TestMkdirRmdirUnlink(t *testing.T) {
	e := setup(t)
	d := filepath.Join(e.mnt, "Projects")
	if err := os.Mkdir(d, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(d, "x.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(d); !errors.Is(err, syscall.ENOTEMPTY) {
		t.Fatalf("rmdir of a full folder: %v", err)
	}
	dirIt := e.byPath(t, d)
	if q := e.queued(t, dirIt); strings.Join(q, ",") != "mkdir" {
		t.Fatalf("queue %v", q)
	}
	x := e.byPath(t, filepath.Join(d, "x.txt"))
	if x.ParentID != dirIt.ID {
		t.Fatal("the new file is not in the new folder")
	}
	// made here and never uploaded: removing it leaves nothing behind
	if err := os.Remove(filepath.Join(d, "x.txt")); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(d); err != nil {
		t.Fatal(err)
	}
	_ = e.st.View(ctx, func(tx *store.Tx) error {
		q, _ := tx.Queue()
		for _, tr := range q {
			if strings.HasPrefix(tr.ItemID, store.LocalPrefix) {
				t.Fatalf("left in the queue: %+v", tr)
			}
		}
		return nil
	})
	// a cloud file: hidden, its deletion queued
	a := filepath.Join(e.mnt, "Docs", "a.txt")
	ai := e.byPath(t, a)
	if err := os.Remove(a); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(a); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("still there")
	}
	if q := e.queued(t, ai); strings.Join(q, ",") != "delete" {
		t.Fatalf("queue %v", q)
	}
	e.sync() // the cloud has not deleted it yet: it must not come back
	if _, err := os.Stat(a); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("a sync brought a deleted file back")
	}
}

func TestRename(t *testing.T) {
	e := setup(t)
	a := filepath.Join(e.mnt, "Docs", "a.txt")
	before := ino(t, a)
	b := filepath.Join(e.mnt, "moved.txt")
	if err := os.Rename(a, b); err != nil {
		t.Fatal(err)
	}
	it := e.byPath(t, b)
	if it.Inode != before || !it.LocalMeta || it.Name != "moved.txt" {
		t.Fatalf("%+v", it)
	}
	if q := e.queued(t, it); strings.Join(q, ",") != "move" {
		t.Fatalf("queue %v", q)
	}
	e.d.Rename(e.ids["a.txt"], "renamed-in-cloud.txt")
	e.sync()
	if _, err := os.Stat(b); err != nil {
		t.Fatal("a cloud rename undid a local rename not sent yet")
	}
	// only the case changes: allowed
	if err := os.Rename(b, filepath.Join(e.mnt, "Moved.txt")); err != nil {
		t.Fatal(err)
	}
	// another name OneDrive sees as the same: refused, never a silent replace
	if err := os.WriteFile(filepath.Join(e.mnt, "other.txt"), []byte("o"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(filepath.Join(e.mnt, "other.txt"), filepath.Join(e.mnt, "MOVED.TXT")); !errors.Is(err, syscall.EEXIST) {
		t.Fatalf("case clash: %v", err)
	}
	if err := os.WriteFile(filepath.Join(e.mnt, "moved.TXT"), []byte("x"), 0o644); !errors.Is(err, syscall.EEXIST) {
		t.Fatalf("create with a case clash: %v", err)
	}
	if err := os.Rename(filepath.Join(e.mnt, "Docs"), filepath.Join(e.mnt, "Docs", "inside")); err == nil {
		t.Fatal("a folder moved into itself")
	}
	if err := os.Rename(filepath.Join(e.mnt, "other.txt"), filepath.Join(e.mnt, "Team", "o.txt")); !errors.Is(err, syscall.EXDEV) {
		t.Fatalf("into a shared drive: %v", err)
	}
}

func TestSafeSaveKeepsCloudItem(t *testing.T) {
	e := setup(t)
	a := filepath.Join(e.mnt, "Docs", "a.txt")
	orig := e.byPath(t, a)
	tmp := filepath.Join(e.mnt, "Docs", ".a.txt.swp")
	if err := os.WriteFile(tmp, []byte("saved by an editor"), 0o644); err != nil {
		t.Fatal(err)
	}
	tmpIno := ino(t, tmp)
	if err := os.Rename(tmp, a); err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(a); string(b) != "saved by an editor" {
		t.Fatalf("%q", b)
	}
	it := e.byPath(t, a)
	if it.ID != orig.ID || it.Inode != tmpIno || !it.Dirty || it.Size != 18 {
		t.Fatalf("the cloud item keeps its ID (history), the inode is the renamed file's: %+v (was %s)", it, orig.ID)
	}
	if q := e.queued(t, it); strings.Join(q, ",") != "upload" {
		t.Fatalf("queue %v: an update, not a delete + new file", q)
	}
	if list(t, filepath.Join(e.mnt, "Docs"))[0] != "a.txt" || len(list(t, filepath.Join(e.mnt, "Docs"))) != 1 {
		t.Fatal(list(t, filepath.Join(e.mnt, "Docs")))
	}
}

func TestBadNames(t *testing.T) {
	e := setup(t)
	for _, n := range []string{"a:b", "CON", "trail.", "~$lock.docx"} {
		if err := os.WriteFile(filepath.Join(e.mnt, n), nil, 0o644); !errors.Is(err, syscall.EINVAL) {
			t.Errorf("%q: %v", n, err)
		}
	}
	if err := os.Mkdir(filepath.Join(e.mnt, "x|y"), 0o755); !errors.Is(err, syscall.EINVAL) {
		t.Errorf("mkdir: %v", err)
	}
}

func TestOfflineChanges(t *testing.T) {
	e := setup(t)
	a := filepath.Join(e.mnt, "Docs", "a.txt")
	if _, err := os.ReadFile(a); err != nil { // a.txt is here now
		t.Fatal(err)
	}
	e.f.C.Wait()
	e.srv.Close()
	if err := os.WriteFile(a, []byte("offline edit"), 0o644); err != nil {
		t.Fatalf("a file here can be changed offline: %v", err)
	}
	f, err := os.OpenFile(filepath.Join(e.mnt, "big.bin"), os.O_RDWR, 0)
	if err == nil {
		f.Close()
		t.Fatal("a file not here cannot be changed offline (it must be downloaded whole first)")
	}
	if err := os.WriteFile(filepath.Join(e.mnt, "new offline.txt"), []byte("n"), 0o644); err != nil {
		t.Fatalf("new files offline: %v", err)
	}
}

// audit 6.159.10 F-06: a file deleted here still showed in its folder's listing (stat said "no such file")
// until the deletion reached the cloud — offline or held, for good
func TestReaddirHidesLocalDeletes(t *testing.T) {
	e := setup(t)
	if err := os.Remove(filepath.Join(e.mnt, "Docs", "a.txt")); err != nil {
		t.Fatal(err)
	}
	ents, err := os.ReadDir(filepath.Join(e.mnt, "Docs"))
	if err != nil {
		t.Fatal(err)
	}
	for _, en := range ents {
		if en.Name() == "a.txt" {
			t.Fatal("listed after its deletion")
		}
	}
}

// audit 6.159.10 F-25: truncate -s 0 with no file open downloaded the whole file first — offline, EIO.
// Cut to nothing, nothing of it is needed.
func TestTruncateZeroOffline(t *testing.T) {
	e := setup(t)
	p := filepath.Join(e.mnt, "big.bin")
	e.srv.Close() // the network is gone; big.bin was never read here
	if err := os.Truncate(p, 0); err != nil {
		t.Fatalf("truncate to 0 offline: %v", err)
	}
	if fi, err := os.Stat(p); err != nil || fi.Size() != 0 {
		t.Fatalf("%v %v", fi, err)
	}
	if q := e.queued(t, e.byPath(t, p)); len(q) != 1 || q[0] != store.KindUpload {
		t.Fatalf("queued %v", q)
	}
}
