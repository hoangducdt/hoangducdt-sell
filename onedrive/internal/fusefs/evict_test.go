package fusefs

import (
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
)

// The cache lets go of a file between its download and its change here: marked changed with nothing behind
// it, an empty or holed file would be uploaded over the cloud's.
func TestCacheDroppedBeforeAChangeIsFetchedAgain(t *testing.T) {
	e := setup(t)
	p := filepath.Join(e.mnt, "big.bin")
	it := e.byPath(t, p)
	a := filepath.Join(e.mnt, "Docs", "a.txt")
	small := e.byPath(t, a)
	var calls atomic.Int32
	hook := func() { // the first drops big.bin; all after it, a.txt
		it := it
		switch n := calls.Add(1); {
		case n == 2:
			return
		case n > 2:
			it = small
		}
		if err := e.f.C.Free(ctx, it); err != nil {
			t.Error(err)
		}
	}
	e.f.afterHydrate.Store(&hook)
	f, err := os.OpenFile(p, os.O_RDWR, 0)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.WriteAt([]byte("XYZ"), 10); err != nil {
		t.Fatal(err)
	}
	f.Close()
	want := []byte(strings.Repeat("0123456789abcdef", 4096))
	copy(want[10:], "XYZ")
	if b, err := os.ReadFile(p); err != nil || string(b) != string(want) {
		t.Fatalf("%d bytes, %v: not the cloud file with the change", len(b), err)
	}
	// dropped every time: refused, and not left marked as changed here
	if f, err := os.OpenFile(a, os.O_RDWR, 0); err == nil {
		f.Close()
		t.Fatal("opened for writing with nothing here")
	}
	if e.byPath(t, a).Dirty {
		t.Fatal("marked changed")
	}
}

func TestAppendToAnEmptyCloudFile(t *testing.T) {
	e := setup(t)
	e.d.AddFile(e.d.RootID, "empty.txt", "")
	e.sync()
	p := filepath.Join(e.mnt, "empty.txt")
	f, err := os.OpenFile(p, os.O_APPEND|os.O_WRONLY, 0)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = f.WriteString("first line")
	f.Close()
	if b, _ := os.ReadFile(p); string(b) != "first line" {
		t.Fatalf("%q", b)
	}
}

// audit 6.160.8 R1-05: a file read here (its contents kept), then emptied in the cloud; a write into it without
// O_TRUNC is a change of the empty file — never one of the old contents still kept here.
func TestWriteIntoAFileEmptiedInTheCloud(t *testing.T) {
	e := setup(t)
	p := filepath.Join(e.mnt, "Docs", "a.txt")
	if b, err := os.ReadFile(p); err != nil || string(b) != "hello from the cloud" {
		t.Fatalf("%q %v", b, err)
	}
	e.d.Write(e.ids["a.txt"], "")
	e.sync()
	f, err := os.OpenFile(p, os.O_WRONLY, 0)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.WriteAt([]byte("ab"), 0); err != nil {
		t.Fatal(err)
	}
	f.Close()
	if b, _ := os.ReadFile(p); string(b) != "ab" {
		t.Fatalf("%q: the old contents came back", b)
	}
	// what is sent too: the old tail kept in the file here went to the cloud before, though this copy read
	// "ab" (rerun of the audit, a real daemon on the fake Google server)
	e.runQueue(t)
	if s, _ := e.d.Content(e.ids["a.txt"]); s != "ab" {
		t.Fatalf("the cloud got %q: the old tail was sent", s)
	}
}
