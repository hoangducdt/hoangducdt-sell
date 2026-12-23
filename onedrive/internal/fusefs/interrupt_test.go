package fusefs

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"sync/atomic"
	"syscall"
	"testing"
	"time"

	"github.com/hanwen/go-fuse/v2/fuse"
)

func TestInterruptedCloseKeepsTheSize(t *testing.T) {
	e := setup(t)
	p := filepath.Join(e.mnt, "Docs", "notes.txt")
	var slow atomic.Bool
	e.st.FaultCommits(func() error {
		if slow.Load() {
			time.Sleep(700 * time.Millisecond)
		}
		return nil
	})
	go func() { time.Sleep(600 * time.Millisecond); slow.Store(true) }()
	out, err := exec.Command("python3", "-I", "-c", `
import os, signal, sys, time
signal.signal(signal.SIGALRM, lambda *a: None)
fd = os.open(sys.argv[1], os.O_CREAT | os.O_WRONLY)
os.write(fd, b"twelve bytes")
time.sleep(1)
signal.setitimer(signal.ITIMER_REAL, 0.2)
try: os.close(fd)
except OSError as x: print("close", x)
`, p).CombinedOutput()
	slow.Store(false)
	if err != nil {
		t.Fatalf("%s %v", out, err)
	}
	time.Sleep(time.Second)
	if b, err := os.ReadFile(p); err != nil || string(b) != "twelve bytes" {
		t.Fatalf("after an interrupted close the file reads %q (%v)", b, err)
	}
	f, err := os.OpenFile(p, os.O_APPEND|os.O_WRONLY, 0)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = f.WriteString("+")
	f.Close()
	it := e.byPath(t, p)
	if raw, _ := os.ReadFile(e.f.C.Path(it.DriveID, it.ID)); string(raw) != "twelve bytes+" {
		t.Fatalf("bytes lost: %q", raw)
	}
}

func TestFailedSaveIsTriedAgain(t *testing.T) {
	e := setup(t)
	p := filepath.Join(e.mnt, "Docs", "notes.txt")
	f, err := os.Create(p)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = f.WriteString("twelve bytes")
	var full atomic.Bool
	full.Store(true)
	e.st.FaultCommits(func() error {
		if full.Load() {
			return errors.New("disk full")
		}
		return nil
	})
	if err := f.Sync(); err == nil {
		t.Fatal("a save that failed was reported as done")
	}
	full.Store(false)
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}
	time.Sleep(200 * time.Millisecond)
	if it := e.byPath(t, p); it.Size != 12 || !it.Dirty {
		t.Fatalf("size %d dirty %v: the failed save was forgotten", it.Size, it.Dirty)
	}
}

func TestFailedSyncIsTriedAgain(t *testing.T) {
	e := setup(t)
	p := filepath.Join(e.mnt, "Docs", "notes.txt")
	f, err := os.Create(p)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	it := e.byPath(t, p)
	r, w, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()
	defer w.Close()
	e.f.mu.Lock()
	e.f.writers[it.Inode].dirty = true
	real := e.f.writers[it.Inode].f
	e.f.writers[it.Inode].f = w
	e.f.mu.Unlock()
	if no := e.f.persist(ctx, it.Inode, true); no == 0 {
		t.Fatal("fsync of a pipe worked")
	}
	e.f.mu.Lock()
	dirty := e.f.writers[it.Inode].dirty
	e.f.writers[it.Inode].f = real
	e.f.mu.Unlock()
	if !dirty {
		t.Fatal("the change was forgotten after fsync failed")
	}
}

func TestADatabaseErrorIsNotCalledExists(t *testing.T) {
	boom := errors.New("database is broken")
	for _, no := range []syscall.Errno{syscall.EEXIST, syscall.ENOENT, syscall.ENOTEMPTY} {
		if got := errno(errOr(boom, no)); got != syscall.EIO {
			t.Fatalf("a failed query with %v reads %v", no, got)
		}
		if got := errno(errOr(context.Canceled, no)); got != syscall.EINTR {
			t.Fatalf("an interrupted query with %v reads %v", no, got)
		}
		if got := errno(errOr(nil, no)); got != no {
			t.Fatalf("%v reads %v", no, got)
		}
	}
}

func TestInterruptedCreateStillCreates(t *testing.T) {
	e := setup(t)
	p := filepath.Join(e.mnt, "Docs", "new.txt")
	e.st.FaultCommits(func() error { time.Sleep(700 * time.Millisecond); return nil })
	out, err := exec.Command("python3", "-I", "-c", `
import os, signal, sys
signal.signal(signal.SIGALRM, lambda *a: None)
signal.setitimer(signal.ITIMER_REAL, 0.2)
try: os.close(os.open(sys.argv[1], os.O_CREAT | os.O_WRONLY)); print("created")
except OSError as x: print("open", x)
`, p).CombinedOutput()
	e.st.FaultCommits(nil)
	if err != nil || string(out) != "created\n" {
		t.Fatalf("%s %v", out, err)
	}
	if _, err := os.Stat(p); err != nil {
		t.Fatal(err)
	}
}

func TestInterruptedMetadataCallsStillAnswer(t *testing.T) {
	e := setup(t)
	p := filepath.Join(e.mnt, "Docs", "notes.txt")
	if err := os.WriteFile(p, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	dir := e.f.known(ino(t, filepath.Dir(p))).Operations().(*node)
	file := e.f.known(ino(t, p)).Operations().(*node)
	gone, cancel := context.WithCancel(ctx)
	cancel()
	if no := file.Getattr(gone, nil, &fuse.AttrOut{}); no != 0 {
		t.Errorf("stat interrupted: %v", no)
	}
	if _, no := dir.Lookup(gone, "notes.txt", &fuse.EntryOut{}); no != 0 {
		t.Errorf("lookup interrupted: %v", no)
	}
	if _, no := dir.Readdir(gone); no != 0 {
		t.Errorf("listing interrupted: %v", no)
	}
	if no := file.Setxattr(gone, XattrPinned, []byte("1"), 0); no != 0 {
		t.Errorf("pin interrupted: %v", no)
	}
}
