package main

import (
	"bytes"
	"context"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime/debug"
	"testing"
	"time"
)

// audit 6.159.10 R3-1: the drive taken off under the daemon (fusermount3 -u, Nautilus' eject) went
// unnoticed: the status still said synced, files saved there went to the local disk, and the next start
// refused the folder. The daemon ends now, not with 0: the service mounts it again.
func TestMountGoneEndsRun(t *testing.T) {
	if _, err := exec.LookPath("fusermount3"); err != nil {
		t.Skip("no fusermount3")
	}
	if f, err := os.OpenFile("/dev/fuse", os.O_RDWR, 0); err != nil {
		t.Skip("no /dev/fuse")
	} else {
		f.Close()
	}
	h := newHarness(t)
	h.writeConfig(t, `{"clientId":"`+h.srv.ClientID+`"}`)
	if code := h.run("login"); code != 0 {
		t.Fatal("login")
	}
	d := h.srv.NewDrive("0A1B2C3D4E5F6071")
	d.AddFile(d.RootID, "hello.txt", "hi")
	mnt := t.TempDir()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan int, 1)
	var stderr bytes.Buffer
	go func() {
		done <- run(ctx, []string{"mount", mnt}, env{
			getenv: func(k string) string {
				switch k {
				case "HOME":
					return h.home
				case "XDG_RUNTIME_DIR":
					return filepath.Join(h.home, "run")
				}
				return ""
			},
			stdout: io.Discard, stderr: &stderr,
			authority: h.srv.AuthorityURL(), graphURL: h.srv.GraphURL(), http: h.srv.Client(), instant: true,
		})
	}()
	for i := 0; ; i++ {
		if _, err := os.ReadFile(filepath.Join(mnt, "hello.txt")); err == nil {
			break
		}
		if i > 200 {
			t.Fatalf("never mounted: %s", stderr.String())
		}
		time.Sleep(20 * time.Millisecond)
	}
	// audit 6.160.8 N8: the mount it made kept, for unmount-stale once it stops
	if b, err := os.ReadFile(filepath.Join(h.home, ".local/state/hoangducdt/onedrive", mountedFile)); err != nil || string(b) != mnt {
		t.Fatalf("mount not kept: %q %v", b, err)
	}
	// audit 6.159.10 P5-1: the daemon's memory bounded (the Go heap grew to hundreds of MB, given back late)
	if l := debug.SetMemoryLimit(-1); l != memoryLimit {
		t.Fatalf("memory limit %d", l)
	}
	if out, err := exec.Command("fusermount3", "-u", mnt).CombinedOutput(); err != nil {
		t.Fatalf("unmount: %v %s", err, out)
	}
	select {
	case code := <-done:
		if code == 0 {
			t.Fatal("ended with 0: the service would not mount it again")
		}
	case <-time.After(5 * time.Second):
		t.Fatal("still running with the drive gone")
	}
}
