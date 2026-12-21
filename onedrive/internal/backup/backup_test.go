package backup

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"syscall"
	"testing"
	"time"

	"sell-onedrive/internal/gdrive"
	"sell-onedrive/internal/names"
	"sell-onedrive/internal/place"
	"sell-onedrive/internal/remote"
)

func write(t *testing.T, p, s string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(s), 0o644); err != nil {
		t.Fatal(err)
	}
}

func read(t *testing.T, p string) string {
	t.Helper()
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestUserDirs(t *testing.T) {
	home := t.TempDir()
	p := filepath.Join(home, "user-dirs.dirs")
	write(t, p, "# comment\nXDG_DESKTOP_DIR=\"$HOME/Màn hình nền\"\nXDG_DOCUMENTS_DIR=\"/abs/Docs\"\nXDG_PICTURES_DIR=\"$HOME/\"\n")
	d := ReadUserDirs(p, home)
	if d["DESKTOP"] != filepath.Join(home, "Màn hình nền") || d["DOCUMENTS"] != "/abs/Docs" {
		t.Fatalf("%v", d)
	}
	if _, ok := d["PICTURES"]; ok { // ($HOME itself: XDG's "not set") — never moved
		t.Fatalf("home itself taken as a folder: %v", d)
	}
	if len(ReadUserDirs(filepath.Join(home, "none"), home)) != 0 {
		t.Fatal("no file: nothing")
	}
}

// Everything moves (folders, hidden files), each file copied whole before its original goes; a name
// already in OneDrive is kept and the moved one renamed; links and special files stay where they were.
func TestMove(t *testing.T) {
	src, dst := t.TempDir(), t.TempDir()
	write(t, filepath.Join(src, "a.txt"), "A")
	write(t, filepath.Join(src, ".hidden"), "H")
	write(t, filepath.Join(src, "sub", "deep", "b.txt"), "B")
	write(t, filepath.Join(src, "same.txt"), "mine")
	write(t, filepath.Join(dst, "same.txt"), "cloud")
	if err := os.Symlink("a.txt", filepath.Join(src, "link")); err != nil {
		t.Fatal(err)
	}
	var last [2]int
	res, err := Move(context.Background(), src, dst, "laptop", names.OneDrive{}, func(done, total int) { last = [2]int{done, total} })
	if err != nil {
		t.Fatal(err)
	}
	if read(t, filepath.Join(dst, "a.txt")) != "A" || read(t, filepath.Join(dst, ".hidden")) != "H" ||
		read(t, filepath.Join(dst, "sub", "deep", "b.txt")) != "B" || read(t, filepath.Join(dst, "same.txt")) != "cloud" ||
		read(t, filepath.Join(dst, "same (laptop).txt")) != "mine" {
		t.Fatal("contents")
	}
	if res.Moved != 4 || res.Renamed != 1 || len(res.Skipped) != 1 || last != [2]int{4, 4} {
		t.Fatalf("%+v %v", res, last)
	}
	left, _ := os.ReadDir(src)
	if len(left) != 1 || left[0].Name() != "link" {
		t.Fatalf("left in the folder: %v (only the link stays; emptied folders go)", left)
	}
	if fi, err := os.Stat(src); err != nil || !fi.IsDir() {
		t.Fatal("the folder itself stays (apps and the user may expect it)")
	}
}

func TestMoveCancelled(t *testing.T) {
	src, dst := t.TempDir(), t.TempDir()
	write(t, filepath.Join(src, "a.txt"), "A")
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := Move(ctx, src, dst, "h", names.OneDrive{}, nil); err == nil {
		t.Fatal("cancelled: an error")
	}
	if read(t, filepath.Join(src, "a.txt")) != "A" {
		t.Fatal("the original went")
	}
}

// Into the mount the rename fails (another file system): copied whole, its time kept, then removed.
func TestMoveAcrossFileSystems(t *testing.T) {
	rename = func(string, string) error { return syscall.EXDEV }
	defer func() { rename = os.Rename }()
	TestMove(t)
	src, dst := t.TempDir(), t.TempDir()
	write(t, filepath.Join(src, "x.txt"), "X")
	old := time.Date(2020, 1, 2, 3, 4, 5, 0, time.UTC)
	_ = os.Chtimes(filepath.Join(src, "x.txt"), old, old)
	if _, err := Move(context.Background(), src, dst, "h", names.OneDrive{}, nil); err != nil {
		t.Fatal(err)
	}
	if fi, err := os.Stat(filepath.Join(dst, "x.txt")); err != nil || !fi.ModTime().Equal(old) {
		t.Fatalf("%v %v", fi, err)
	}
}

// audit 6.159.10 F-04 / F-R2-07: a name OneDrive refuses (":", "desktop.ini"…) is left where it was,
// listed, and the move goes on — it stopped there for good before, every retry failing on it
func TestMoveSkipsRefusedNames(t *testing.T) {
	src, dst := t.TempDir(), t.TempDir()
	write(t, filepath.Join(src, "a.txt"), "A")
	write(t, filepath.Join(src, "log 12:30.txt"), "L")
	write(t, filepath.Join(src, "sub", "desktop.ini"), "D")
	write(t, filepath.Join(src, "z.txt"), "Z")
	res, err := Move(context.Background(), src, dst, "h", names.OneDrive{}, nil)
	if err != nil {
		t.Fatal(err)
	}
	if res.Moved != 2 || read(t, filepath.Join(dst, "z.txt")) != "Z" {
		t.Fatalf("%+v", res)
	}
	if len(res.Left) != 2 || read(t, filepath.Join(src, "log 12:30.txt")) != "L" || read(t, filepath.Join(src, "sub", "desktop.ini")) != "D" {
		t.Fatalf("%+v", res)
	}
}

// a name taken in OneDrive under another case ("Note.txt" there, "note.txt" moved): the drive answers
// "exists" though the name looked free — the file goes in as "note (host).txt"
func TestMoveCaseClashGetsHostName(t *testing.T) {
	src, dst := t.TempDir(), t.TempDir()
	write(t, filepath.Join(src, "note.txt"), "n")
	rename = func(from, to string) error {
		if filepath.Base(to) == "note.txt" {
			return syscall.EEXIST
		}
		return os.Rename(from, to)
	}
	defer func() { rename = os.Rename }()
	res, err := Move(context.Background(), src, dst, "h", names.OneDrive{}, nil)
	if err != nil || res.Moved != 1 || read(t, filepath.Join(dst, "note (h).txt")) != "n" {
		t.Fatalf("%+v %v", res, err)
	}
}

// audit 6.159.10 F-R2-05: a folder of another disk inside the one backed up is not walked
func TestMoveStaysOnOneDisk(t *testing.T) {
	src, dst := t.TempDir(), t.TempDir()
	write(t, filepath.Join(src, "a.txt"), "A")
	write(t, filepath.Join(src, "disk", "b.txt"), "B")
	sameDisk = func(root, p string) bool { return filepath.Base(p) != "disk" }
	defer func() { sameDisk = onSameDisk }()
	res, err := Move(context.Background(), src, dst, "h", names.OneDrive{}, nil)
	if err != nil || res.Moved != 1 || read(t, filepath.Join(src, "disk", "b.txt")) != "B" {
		t.Fatalf("%+v %v", res, err)
	}
}

// audit 6.160.8 R1-04: a folder backed up that holds a drive's downloaded files (the hidden folder beside a
// drive's own, marked by place) leaves them where they are — the other drive's only copy of what it did not send.
func TestMoveLeavesADrivesContents(t *testing.T) {
	src, dst := t.TempDir(), t.TempDir()
	write(t, filepath.Join(src, "a.txt"), "A")
	write(t, filepath.Join(src, ".GoogleDrive-data", place.MarkName), "/state/gdrive/files-place.json")
	write(t, filepath.Join(src, ".GoogleDrive-data", "drive", "id1"), "unsent")
	res, err := Move(context.Background(), src, dst, "laptop", names.OneDrive{}, nil)
	if err != nil {
		t.Fatal(err)
	}
	if read(t, filepath.Join(src, ".GoogleDrive-data", "drive", "id1")) != "unsent" || res.Moved != 1 {
		t.Fatalf("%+v", res)
	}
	if _, err := os.Stat(filepath.Join(dst, ".GoogleDrive-data")); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("the other drive's contents were moved in")
	}
}

// audit 6.160.8 R3-H8 / R1-22: the names left out were OneDrive's ("CON", "a:b.txt") whichever drive it was;
// Google takes them — moved; OneDrive still leaves them.
func TestBackupUsesTheDrivesNames(t *testing.T) {
	for _, c := range []struct {
		rules remote.Names
		left  int
	}{{gdrive.New(gdrive.Options{}).Names(), 0}, {names.OneDrive{}, 3}} {
		src, dst := t.TempDir(), t.TempDir()
		for _, n := range []string{"CON", "a:b.txt", "what?.txt", "ok.txt"} {
			_ = os.WriteFile(filepath.Join(src, n), []byte(n), 0o600)
		}
		res, err := Move(context.Background(), src, dst, "h", c.rules, nil)
		if err != nil || len(res.Left) != c.left {
			t.Fatalf("%T: %+v %v", c.rules, res, err)
		}
		if _, err := os.Stat(filepath.Join(dst, "ok.txt")); err != nil {
			t.Fatal(err)
		}
	}
}
