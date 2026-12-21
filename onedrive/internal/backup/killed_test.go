package backup

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"

	"sell-onedrive/internal/names"
	"time"
)

// audit 6.159.10 F-27: the daemon stopped mid-copy (into the drive: another file system) left a cut copy
// under the file's own name — uploaded as is — and the original behind; the next run added "name (host)"
// beside it. Killed now, only a hidden part is left, and the next run takes it away and copies again.
func TestKilledMidCopyLeavesNoCutFile(t *testing.T) {
	if os.Getenv("BACKUP_CHILD_SRC") != "" { // the child: moves, until killed
		rename = func(string, string) error { return syscall.EXDEV }
		_, _ = Move(context.Background(), os.Getenv("BACKUP_CHILD_SRC"), os.Getenv("BACKUP_CHILD_DST"), "h", names.OneDrive{}, nil)
		os.Exit(0)
	}
	src, dst := t.TempDir(), t.TempDir()
	const size = 64 << 20
	f, _ := os.Create(filepath.Join(src, "big.bin"))
	_ = f.Truncate(size)
	f.Close()
	cmd := exec.Command(os.Args[0], "-test.run=^TestKilledMidCopyLeavesNoCutFile$")
	cmd.Env = append(os.Environ(), "BACKUP_CHILD_SRC="+src, "BACKUP_CHILD_DST="+dst)
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline); {
		if ents, _ := os.ReadDir(dst); len(ents) > 0 {
			break
		}
		time.Sleep(200 * time.Microsecond)
	}
	_ = cmd.Process.Kill()
	_ = cmd.Wait()
	ents, _ := os.ReadDir(dst)
	for _, en := range ents {
		fi, _ := en.Info()
		if !strings.HasPrefix(en.Name(), ".") && fi.Size() != size {
			t.Fatalf("%s: %d of %d bytes under its own name", en.Name(), fi.Size(), size)
		}
	}
	if _, err := os.Stat(filepath.Join(dst, "big.bin")); err == nil {
		t.Skip("the copy ended before the kill: nothing cut to see here")
	}
	rename = func(string, string) error { return syscall.EXDEV }
	defer func() { rename = os.Rename }()
	if res, err := Move(context.Background(), src, dst, "h", names.OneDrive{}, nil); err != nil || res.Moved != 1 || res.Renamed != 0 {
		t.Fatalf("%+v %v: run again", res, err)
	}
	ents, _ = os.ReadDir(dst)
	if len(ents) != 1 || ents[0].Name() != "big.bin" {
		t.Fatalf("%v: only the file, whole", ents)
	}
	if fi, _ := os.Stat(filepath.Join(dst, "big.bin")); fi.Size() != size {
		t.Fatalf("%d", fi.Size())
	}
}
