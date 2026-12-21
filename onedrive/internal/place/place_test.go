package place

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"

	"golang.org/x/sys/unix"
)

type env struct {
	t          *testing.T
	home, disk string
	o          Options
	onDisk     func() bool
}

// setup: home and disk are folders taken for two disks; the contents are in home.
func setup(t *testing.T) *env {
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	e := &env{t: t, home: root + "/home", disk: root + "/disk"}
	for _, d := range []string{e.home, e.disk} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	mounted := true
	e.onDisk = func() bool { mounted = !mounted; return mounted }
	dev, ren, av := device, rename, avail
	t.Cleanup(func() { device, rename, avail = dev, ren, av })
	num := func(p string) uint64 {
		if mounted && (p == e.disk || strings.HasPrefix(p, e.disk+"/")) {
			return 2
		}
		return 1
	}
	device = func(p string) (uint64, error) {
		if _, err := os.Stat(p); err != nil {
			return 0, err
		}
		return num(p), nil
	}
	rename = func(a, b string) error {
		if num(a) != num(filepath.Dir(b)) {
			return &os.LinkError{Op: "rename", Old: a, New: b, Err: syscall.EXDEV}
		}
		return os.Rename(a, b)
	}
	e.o = Options{Record: e.home + "/st/files-place.json", Default: e.home + "/st/files", Mount: e.disk + "/OneDrive"}
	return e
}

func (e *env) fill(dir string) {
	e.t.Helper()
	if err := os.MkdirAll(dir+"/d1", 0o700); err != nil {
		e.t.Fatal(err)
	}
	for _, n := range []string{"a!1", "A!1", "local:1"} {
		if err := os.WriteFile(dir+"/d1/"+n, []byte("content of "+n), 0o600); err != nil {
			e.t.Fatal(err)
		}
	}
	f, err := os.Create(dir + "/d1/half")
	if err != nil {
		e.t.Fatal(err)
	}
	defer f.Close()
	if err := f.Truncate(512 << 20); err != nil {
		e.t.Fatal(err)
	}
	if _, err := f.WriteAt([]byte("middle"), 256<<20); err != nil {
		e.t.Fatal(err)
	}
}

func (e *env) check(dir string) {
	e.t.Helper()
	for _, n := range []string{"a!1", "A!1", "local:1"} {
		if b, err := os.ReadFile(dir + "/d1/" + n); err != nil || string(b) != "content of "+n {
			e.t.Fatalf("%s: %q %v", n, b, err)
		}
	}
	f, err := os.Open(dir + "/d1/half")
	if err != nil {
		e.t.Fatal(err)
	}
	defer f.Close()
	b := make([]byte, 6)
	if _, err := f.ReadAt(b, 256<<20); err != nil || string(b) != "middle" {
		e.t.Fatalf("half: %q %v", b, err)
	}
	fi, _ := f.Stat()
	if fi.Size() != 512<<20 || used(fi) > 1<<20 {
		e.t.Fatalf("half: size %d, %d on the disk: its holes were filled", fi.Size(), used(fi))
	}
}

func (e *env) open() Result {
	e.t.Helper()
	r, err := Open(context.Background(), e.o)
	if err != nil {
		e.t.Fatal(err)
	}
	return r
}

func (e *env) none(ps ...string) {
	e.t.Helper()
	for _, p := range ps {
		if exists(p) {
			e.t.Fatalf("%s is left", p)
		}
	}
}

// The real machine, 2026-12-21: OneDrive's folder on another disk, its 87 GB of files in the home folder's.
func TestContentsFollowTheFolder(t *testing.T) {
	e := setup(t)
	e.fill(e.o.Default)
	data := e.disk + "/.OneDrive-data"
	var last int64
	e.o.Progress = func(to string, done, total int64) { last = total }
	if r := e.open(); r.Dir != data || r.Problem != "" {
		t.Fatalf("%+v", r)
	}
	e.check(data)
	e.none(e.o.Default, data+".part")
	if last == 0 {
		t.Error("no progress")
	}
	if r := e.open(); r.Dir != data { // (the next start: nothing to do)
		t.Fatalf("%+v", r)
	}
	// another folder of the same disk: by a rename
	e.o.Mount = e.disk + "/Cloud/One"
	if r := e.open(); r.Dir != e.disk+"/Cloud/.One-data" {
		t.Fatalf("%+v", r)
	}
	e.none(data)
	// a folder for one run only: left where they are
	e.o.Mount = ""
	if r := e.open(); r.Dir != e.disk+"/Cloud/.One-data" {
		t.Fatalf("%+v", r)
	}
	// back home
	e.o.Mount = e.home + "/OneDrive"
	if r := e.open(); r.Dir != e.o.Default {
		t.Fatalf("%+v", r)
	}
	e.check(e.o.Default)
	e.none(e.disk + "/Cloud/.One-data")
}

func TestNewDriveStartsOnTheFoldersDisk(t *testing.T) {
	e := setup(t)
	if r := e.open(); r.Dir != e.disk+"/.OneDrive-data" || !exists(r.Dir) {
		t.Fatalf("%+v", r)
	}
	e = setup(t)
	e.o.Mount = e.home + "/OneDrive"
	if r := e.open(); r.Dir != e.o.Default || exists(e.o.Record) {
		t.Fatalf("%+v", r)
	}
}

// Stopped half way: what came over is kept and the move goes on; changed since, a file is copied again.
func TestCutMoveGoesOn(t *testing.T) {
	e := setup(t)
	e.fill(e.o.Default)
	ctx, cancel := context.WithCancel(context.Background())
	e.o.Progress = func(string, int64, int64) { cancel() }
	if _, err := Open(ctx, e.o); !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}
	e.check(e.o.Default)
	p := e.disk + "/.OneDrive-data.part/d1"
	if err := os.MkdirAll(p, 0o700); err != nil {
		t.Fatal(err)
	}
	old := time.Now().Add(-time.Hour)
	if err := errors.Join(os.WriteFile(p+"/a!1", []byte("older of a!1 "), 0o600), os.Chtimes(p+"/a!1", old, old),
		os.WriteFile(p+"/freed", nil, 0o600)); err != nil {
		t.Fatal(err)
	}
	e.o.Progress = nil
	r := e.open()
	e.check(r.Dir)
	e.none(r.Dir+"/d1/freed", e.o.Default)
}

// Cut between the last steps (the copy named, not recorded yet): that copy is whole, the old one goes.
func TestCutBeforeTheRecord(t *testing.T) {
	e := setup(t)
	e.fill(e.o.Default)
	data := e.disk + "/.OneDrive-data"
	e.fill(data)
	if err := errors.Join(mark(data, e.o), mark(e.o.Default, e.o)); err != nil { // (as its own copy is)
		t.Fatal(err)
	}
	if err := (&record{Dir: e.o.Default, Moving: data}).save(e.o.Record); err != nil {
		t.Fatal(err)
	}
	if r := e.open(); r.Dir != data {
		t.Fatalf("%+v", r)
	}
	e.check(data)
	e.none(e.o.Default)
}

// Not enough room, or a place that can't hold them: the contents stay, and why is said.
func TestStaysWhenItCannotMove(t *testing.T) {
	e := setup(t)
	e.fill(e.o.Default)
	avail = func(string) (int64, error) { return spare, nil }
	if r := e.open(); r.Dir != e.o.Default || r.Problem != NoSpace {
		t.Fatalf("%+v", r)
	}
	e.check(e.o.Default)
	e.none(e.disk+"/.OneDrive-data", e.disk+"/.OneDrive-data.part")
	if os.Getuid() == 0 {
		return
	}
	if err := os.Chmod(e.disk, 0o555); err != nil {
		t.Fatal(err)
	}
	defer func() { _ = os.Chmod(e.disk, 0o755) }()
	if r := e.open(); r.Dir != e.o.Default || r.Problem != Denied {
		t.Fatalf("%+v", r)
	}
	e.check(e.o.Default)
}

// The disk not mounted: nothing starts over an empty place; another folder chosen: only when all was sent.
func TestDiskGone(t *testing.T) {
	e := setup(t)
	e.fill(e.o.Default)
	e.open()
	e.onDisk() // (off)
	if _, err := Current(e.o); !errors.Is(err, ErrDisk) {
		t.Fatal(err)
	}
	if _, err := Open(context.Background(), e.o); !errors.Is(err, ErrDisk) {
		t.Fatal(err)
	}
	e.o.Mount = e.home + "/OneDrive"
	unsent := true
	e.o.Unsent = func() (bool, error) { return unsent, nil }
	if _, err := Current(e.o); err != nil {
		t.Fatal(err)
	}
	if _, err := Open(context.Background(), e.o); !errors.Is(err, ErrDisk) {
		t.Fatal(err)
	}
	unsent = false
	if r := e.open(); r.Dir != e.o.Default || !exists(e.o.Default) {
		t.Fatalf("%+v", r)
	}
	e.onDisk() // (on again: untouched, and not used)
	e.check(e.disk + "/.OneDrive-data")
	// the same disk chosen again: what is there is of before — set aside, never taken or removed
	e.o.Mount = e.disk + "/OneDrive"
	if r := e.open(); r.Dir != e.disk+"/.OneDrive-data" || exists(r.Dir+"/d1") {
		t.Fatalf("%+v", r)
	}
	e.check(e.disk + "/.OneDrive-data.old1")
}

// A link the user put in the place of the folder, or a broken record: nothing is moved, nothing guessed.
func TestLeavesWhatIsNotItsOwn(t *testing.T) {
	e := setup(t)
	e.fill(e.home + "/mine")
	if err := errors.Join(os.MkdirAll(filepath.Dir(e.o.Default), 0o700), os.Symlink(e.home+"/mine", e.o.Default)); err != nil {
		t.Fatal(err)
	}
	if r := e.open(); r.Dir != e.o.Default {
		t.Fatalf("%+v", r)
	}
	e.check(e.home + "/mine")
	if err := os.WriteFile(e.o.Record, []byte(`{"dir":`), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := Open(context.Background(), e.o); err == nil {
		t.Fatal("a broken record was taken")
	}
}

// Two real file systems, when the machine has them.
func TestRealDisks(t *testing.T) {
	a := t.TempDir()
	b, err := os.MkdirTemp("/dev/shm", "place")
	if err != nil {
		t.Skip(err)
	}
	defer os.RemoveAll(b)
	var x, y unix.Stat_t
	if unix.Stat(a, &x) != nil || unix.Stat(b, &y) != nil || x.Dev == y.Dev {
		t.Skip("one file system")
	}
	e := &env{t: t, o: Options{Record: a + "/st/place.json", Default: a + "/st/files", Mount: b + "/OneDrive"}}
	e.fill(e.o.Default)
	r := e.open()
	if why := r.Problem; why == NoSpace {
		t.Skip("no room in /dev/shm")
	}
	if r.Dir != b+"/.OneDrive-data" {
		t.Fatalf("%+v", r)
	}
	e.check(r.Dir)
	e.none(e.o.Default)
}

// audit 6.160.8 R1-01 / R3-C1: a ".part" beside the new place that this drive did not make is not removed.
func TestForeignPartIsKept(t *testing.T) {
	e := setup(t)
	e.fill(e.o.Default)
	foreign := e.disk + "/.OneDrive-data.part"
	if err := errors.Join(os.MkdirAll(foreign, 0o755), os.WriteFile(foreign+"/mine.txt", []byte("the user's"), 0o644)); err != nil {
		t.Fatal(err)
	}
	r := e.open()
	e.check(r.Dir)
	if b, err := os.ReadFile(foreign + ".old1/mine.txt"); err != nil || string(b) != "the user's" {
		t.Fatalf("the user's .part: %q %v", b, err)
	}
}

// audit 6.160.8 R1-02 / R3-C3: a move recorded as begun, and a folder at its place this drive did not make
// (no copy of its own was ever finished there): not taken for the contents, the old ones not removed.
func TestResumeTakesOnlyItsOwnCopy(t *testing.T) {
	e := setup(t)
	e.fill(e.o.Default)
	data := e.disk + "/.OneDrive-data"
	if err := errors.Join(os.MkdirAll(data, 0o755), os.WriteFile(data+"/other", []byte("x"), 0o644)); err != nil {
		t.Fatal(err)
	}
	if err := (&record{Dir: e.o.Default, Moving: data}).save(e.o.Record); err != nil {
		t.Fatal(err)
	}
	r := e.open()
	e.check(r.Dir)
	if b, err := os.ReadFile(data + ".old1/other"); err != nil || string(b) != "x" {
		t.Fatalf("the folder that was there: %q %v", b, err)
	}
}

// audit 6.160.8 R1-02: the record renamed into place, then its folder not synced: the move is done (the record
// is what the next start reads) — not undone by renaming the contents away from where it points.
func TestRecordPublishedButNotSynced(t *testing.T) {
	e := setup(t)
	e.fill(e.o.Default)
	sd := syncDir
	t.Cleanup(func() { syncDir = sd })
	syncDir = func(p string) error {
		if p == filepath.Dir(e.o.Record) {
			if b, _ := os.ReadFile(e.o.Record); strings.Contains(string(b), `"drop"`) {
				return syscall.EIO
			}
		}
		return sd(p)
	}
	r, err := Open(context.Background(), e.o)
	syncDir = sd
	data := e.disk + "/.OneDrive-data"
	if err != nil || r.Dir != data {
		t.Fatalf("%+v %v", r, err)
	}
	e.check(data)
	r = e.open()
	e.check(r.Dir)
	e.none(e.o.Default)
}

// audit 6.160.8 R1-03 / R3-C2: two drives never share their contents — folders whose names differ by a dot,
// and a place already holding another drive's contents (refused, those left as they are).
func TestDrivesNeverShareContents(t *testing.T) {
	if Beside("/d/Cloud") == Beside("/d/.Cloud") {
		t.Fatal("/d/Cloud and /d/.Cloud share " + Beside("/d/Cloud"))
	}
	e := setup(t)
	e.fill(e.o.Default)
	a := e.open()
	other := e.o
	other.Record, other.Default = e.home+"/st2/files-place.json", e.home+"/st2/files"
	e.fill(other.Default)
	r, err := Open(context.Background(), other)
	if err != nil || r.Dir != other.Default || r.Problem != Denied {
		t.Fatalf("%+v %v", r, err)
	}
	e.check(a.Dir)
	e.check(other.Default)
	e.none(a.Dir + ".old1")
}

// audit 6.160.8 R3-H9: another disk at the same mount point (the contents' folder not on it): with changes
// not sent, their only copy was on the other disk — not started over an empty folder (ErrDisk, as a disk not
// mounted); all sent, a new folder (downloaded again as opened).
func TestAnotherDiskAtTheSameMountPoint(t *testing.T) {
	e := setup(t)
	e.fill(e.o.Default)
	data := e.open().Dir
	if err := os.Rename(data, e.disk+"/elsewhere"); err != nil { // (what the new disk lacks)
		t.Fatal(err)
	}
	unsent := true
	e.o.Unsent = func() (bool, error) { return unsent, nil }
	if _, err := Open(context.Background(), e.o); !errors.Is(err, ErrDisk) {
		t.Fatalf("Open: %v", err)
	}
	unsent = false
	if r := e.open(); r.Dir != data { // (made by the cache, empty)
		t.Fatalf("%+v", r)
	}
}

// audit 6.160.8 R2-07: a folder others can write to (a shared 1777 one): another user could swap the copy
// being made for a link between its removal and its making. Not taken as the contents' place.
func TestProbeRefusesWorldWritableParent(t *testing.T) {
	d := filepath.Join(t.TempDir(), "shared")
	if err := os.Mkdir(d, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(d, 0o1777); err != nil {
		t.Fatal(err)
	}
	if why, err := probe(d); err == nil || why != Denied {
		t.Fatalf("%q %v", why, err)
	}
	if err := os.Chmod(d, 0o755); err != nil {
		t.Fatal(err)
	}
	if _, err := probe(d); err != nil {
		t.Fatal(err)
	}
}

// audit 6.160.8 N1: another drive's folder (a FUSE mount) inside a folder this drive removes or copies — the
// old contents after a move, a copy no longer wanted, a store reset: never gone through, never emptied.
func TestRemoveTreeStopsAtAMountInside(t *testing.T) {
	e := setup(t)
	old := e.home + "/old"
	inner := old + "/sub" // (the other drive's mount)
	if err := os.MkdirAll(inner, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(inner+"/cloud.txt", []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	dev := device
	device = func(p string) (uint64, error) {
		if p == inner || strings.HasPrefix(p, inner+"/") {
			return 9, nil
		}
		return dev(p)
	}
	if err := RemoveTree(old); err == nil {
		t.Fatal("removed through a mount")
	}
	if _, err := os.Stat(inner + "/cloud.txt"); err != nil {
		t.Fatalf("the other drive's file: %v", err)
	}
	if err := copyTree(context.Background(), old, e.home+"/copy", func(int64, int64) {}); err == nil {
		t.Fatal("copied through a mount")
	}
	if _, err := os.Stat(e.home + "/copy/sub/cloud.txt"); err == nil {
		t.Fatal("the other drive's files copied")
	}
	device = dev
	if err := RemoveTree(old); err != nil || exists(old) {
		t.Fatalf("one disk: %v", err)
	}
}

// audit 6.160.8 N1: a drive's folder inside contents marked as a drive's (its own, the other's, a default
// place, a copy being made): refused, not mounted there.
func TestMountInsideContentsRefused(t *testing.T) {
	e := setup(t)
	// (the other drive's contents kept at their default place: "space", "failed"…)
	other := Options{Record: e.home + "/st2/files-place.json", Default: e.home + "/st2/files"}
	if err := os.MkdirAll(other.Default, 0o700); err != nil {
		t.Fatal(err)
	}
	if _, err := Open(context.Background(), other); err != nil {
		t.Fatal(err)
	}
	if got := InsideContents(other.Default + "/x/OneDrive"); got != other.Default {
		t.Fatalf("InsideContents: %q", got)
	}
	if got := InsideContents(e.disk + "/OneDrive"); got != "" {
		t.Fatalf("a plain folder: %q", got)
	}
	e.o.Mount = other.Default + "/x/OneDrive"
	if _, err := Open(context.Background(), e.o); err == nil {
		t.Fatal("opened with its folder inside another drive's contents")
	}
}

// audit 6.160.8 R3b-H1: the mark named the record file by its path — the home renamed or moved, XDG_STATE_HOME
// set, both drives refused their own contents for good ("holds another drive's files"). A mark made then
// (the record's old path, gone now) is taken back and made again; another drive's is never taken.
func TestMarkSurvivesMovedStateDir(t *testing.T) {
	e := setup(t)
	if _, err := Open(context.Background(), e.o); err != nil {
		t.Fatal(err)
	}
	data := Beside(e.o.Mount)
	if err := os.WriteFile(data+"/"+markName, []byte(e.o.Record), 0o600); err != nil { // (a mark of before)
		t.Fatal(err)
	}
	if err := os.MkdirAll(e.home+"/new", 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(e.home+"/st", e.home+"/new/st"); err != nil {
		t.Fatal(err)
	}
	moved := e.o
	moved.Record, moved.Default = e.home+"/new/st/files-place.json", e.home+"/new/st/files"
	r, err := Open(context.Background(), moved)
	if err != nil || r.Problem != "" || r.Dir != data {
		t.Fatalf("%+v %v: its own contents refused", r, err)
	}
	if b, _ := os.ReadFile(data + "/" + markName); strings.HasPrefix(string(b), "/") {
		t.Fatalf("mark %q: still a path", b)
	}
	// moved again, the new mark with it
	if err := os.Rename(e.home+"/new/st", e.home+"/st"); err != nil {
		t.Fatal(err)
	}
	if r, err := Open(context.Background(), e.o); err != nil || r.Problem != "" || r.Dir != data {
		t.Fatalf("%+v %v: moved back", r, err)
	}
}

func TestMarkFromOtherAccountStillRefused(t *testing.T) {
	e := setup(t)
	data := Beside(e.o.Mount)
	if err := os.MkdirAll(data, 0o700); err != nil {
		t.Fatal(err)
	}
	// the other drive's mark, of before (a path gone) and of now
	for _, m := range []string{e.home + "/gone/gdrive/files-place.json", "gdrive:0123"} {
		if err := os.WriteFile(data+"/"+markName, []byte(m), 0o600); err != nil {
			t.Fatal(err)
		}
		if r, err := Open(context.Background(), e.o); err == nil && r.Dir == data {
			t.Fatalf("%s: another drive's contents taken", m)
		}
		if b, _ := os.ReadFile(data + "/" + markName); string(b) != m {
			t.Fatalf("its mark changed: %q", b)
		}
	}
}

// audit 6.160.8 R3b-H4: a folder chosen through a link of the user's own (~/Data -> /mnt/F): the link's own
// mode (0777) was taken as "others can write", the contents kept on the system disk. Its target is what counts.
func TestProbeThroughSymlinkedParent(t *testing.T) {
	root := t.TempDir()
	target := filepath.Join(root, "disk")
	if err := os.Mkdir(target, 0o755); err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(root, "Data")
	if err := os.Symlink(target, link); err != nil {
		t.Fatal(err)
	}
	if why, err := probe(link); err != nil {
		t.Fatalf("%q %v: refused through the user's link", why, err)
	}
	if err := os.Chmod(target, 0o1777); err != nil { // (its target shared: refused as before)
		t.Fatal(err)
	}
	if why, err := probe(link); err == nil || why != Denied {
		t.Fatalf("%q %v: a shared target taken", why, err)
	}
	// a link in a folder others can write in: could be swapped for another — refused
	if err := os.Chmod(target, 0o755); err != nil {
		t.Fatal(err)
	}
	shared := filepath.Join(root, "shared")
	if err := os.Mkdir(shared, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(shared, 0o1777); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(target, shared+"/Data"); err != nil {
		t.Fatal(err)
	}
	if why, err := probe(shared + "/Data"); err == nil || why != Denied {
		t.Fatalf("%q %v: a link others could swap", why, err)
	}
}

// audit 6.160.8.10 F7: the old contents not removed (a disk mounted inside them meanwhile): the drive did not
// start at all. It starts, on the contents moved; the old ones are removed at a later start.
func TestDropRefusedKeepsRunning(t *testing.T) {
	e := setup(t)
	e.fill(e.o.Default)
	inner := e.o.Default + "/d1"
	mountedInside := true // (from when the copy has its name: a disk mounted inside the old one then)
	dev := device
	device = func(p string) (uint64, error) {
		if mountedInside && exists(e.disk+"/.OneDrive-data") && (p == inner || strings.HasPrefix(p, inner+"/")) {
			return 9, nil
		}
		return dev(p)
	}
	r, err := Open(context.Background(), e.o)
	if err != nil {
		t.Fatalf("not started: %v", err)
	}
	if r.Dir != e.disk+"/.OneDrive-data" {
		t.Fatalf("%+v", r)
	}
	e.check(r.Dir)
	if !exists(inner) {
		t.Fatal("removed through the mount")
	}
	mountedInside = false
	if r := e.open(); r.Dir != e.disk+"/.OneDrive-data" {
		t.Fatalf("%+v", r)
	}
	e.none(e.o.Default)
}
