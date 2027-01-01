package ops

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"

	"golang.org/x/sys/unix"
)

func put(t *testing.T, p, body string) string {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	return p
}

func body(t *testing.T, p string) string {
	t.Helper()
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func gone(t *testing.T, p string) {
	t.Helper()
	if _, err := os.Lstat(p); !errors.Is(err, fs.ErrNotExist) {
		t.Fatalf("%s is still there (%v)", p, err)
	}
}

func noParts(t *testing.T, dir string) {
	t.Helper()
	_ = filepath.WalkDir(dir, func(p string, d fs.DirEntry, _ error) error {
		if IsPart(d.Name()) {
			t.Errorf("left behind: %s", p)
		}
		return nil
	})
}

func two(t *testing.T) (string, string) {
	d := t.TempDir()
	a, b := filepath.Join(d, "a"), filepath.Join(d, "b")
	for _, x := range []string{a, b} {
		if err := os.Mkdir(x, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	return a, b
}

func picks(c Choice, seen *int) func(context.Context, Clash) Choice {
	return func(context.Context, Clash) Choice { *seen++; return c }
}

func across() *Job {
	return &Job{hands: 1, crossed: func(from, to string) error {
		return &os.LinkError{Op: "rename", Old: from, New: to, Err: unix.EXDEV}
	}}
}

func TestCopyKeepsContentNameModeTimeAttrsAndLinks(t *testing.T) {
	a, b := two(t)
	odd := "x\n%\xff é.txt"
	f := put(t, filepath.Join(a, "d", odd), "hello")
	old := time.Unix(1_000_000_000, 123_456_000)
	_ = unix.Setxattr(f, "user.note", []byte("n"), 0)
	if err := errors.Join(os.Chmod(f, 0o4750), os.Symlink("nowhere", filepath.Join(a, "d", "l")),
		os.Mkdir(filepath.Join(a, "d", "ro"), 0o755), os.Chtimes(f, old, old)); err != nil {
		t.Fatal(err)
	}
	put(t, filepath.Join(a, "d", "ro", "in"), "1")
	_ = os.Chmod(filepath.Join(a, "d", "ro"), 0o555)
	_ = os.Chtimes(filepath.Join(a, "d"), old, old)
	r := (&Job{}).Copy(t.Context(), []string{filepath.Join(a, "d")}, b)
	if len(r.Failed) > 0 || len(r.Made) != 1 || r.Made[0].To != filepath.Join(b, "d") {
		t.Fatalf("%+v", r)
	}
	g := filepath.Join(b, "d", odd)
	fi, err := os.Stat(g)
	if err != nil || body(t, g) != "hello" || fi.Mode() != 0o750 || !fi.ModTime().Equal(old) {
		t.Fatalf("%v %v", fi, err)
	}
	if l, _ := os.Readlink(filepath.Join(b, "d", "l")); l != "nowhere" {
		t.Fatalf("link: %q", l)
	}
	if fi, _ := os.Stat(filepath.Join(b, "d", "ro")); fi.Mode().Perm() != 0o555 {
		t.Fatalf("folder mode: %v", fi.Mode())
	}
	if fi, _ := os.Stat(filepath.Join(b, "d")); !fi.ModTime().Equal(old) {
		t.Fatalf("folder time: %v", fi.ModTime())
	}
	buf := make([]byte, 8)
	if n, err := unix.Getxattr(f, "user.note", buf); err == nil {
		if m, err := unix.Getxattr(g, "user.note", buf); err != nil || m != n {
			t.Fatalf("attribute lost: %v", err)
		}
	}
	noParts(t, b)
	for _, d := range []string{a, b} {
		_ = os.Chmod(filepath.Join(d, "d", "ro"), 0o755)
	}
}

func TestSparseFileStaysSparse(t *testing.T) {
	a, b := two(t)
	p := put(t, filepath.Join(a, "s"), "head")
	f, _ := os.OpenFile(p, os.O_WRONLY, 0)
	_, _ = f.WriteAt([]byte("tail"), 64<<20)
	_ = f.Truncate(128 << 20)
	f.Close()
	var j Job
	if r := j.Copy(t.Context(), []string{p}, b); len(r.Failed) > 0 {
		t.Fatal(r)
	}
	fi, _ := os.Stat(filepath.Join(b, "s"))
	if fi.Size() != 128<<20 || fi.Sys().(*syscall.Stat_t).Blocks*512 > 32<<20 {
		t.Fatalf("size %d, blocks %d", fi.Size(), fi.Sys().(*syscall.Stat_t).Blocks)
	}
	x, y := body(t, p), body(t, filepath.Join(b, "s"))
	if x != y {
		t.Fatal("content differs")
	}
}

func TestSlowPathCopiesTheSameBytes(t *testing.T) {
	a, b := two(t)
	want := bytes.Repeat([]byte("0123456789abcdef"), 200_000)
	p := put(t, filepath.Join(a, "f"), string(want))
	in, _ := os.Open(p)
	defer in.Close()
	out, _ := os.OpenFile(filepath.Join(b, "f"), os.O_CREATE|os.O_RDWR|os.O_APPEND, 0o600)
	out.Close()
	out, _ = os.OpenFile(filepath.Join(b, "f"), os.O_RDWR, 0o600)
	defer out.Close()
	var n int64
	if short, err := segment(t.Context(), out, in, 0, int64(len(want))+99, func(d int64) { n += d }); err != nil || short != int64(len(want)) {
		t.Fatal(short, err)
	}
	if n != int64(len(want)) || body(t, out.Name()) != string(want) {
		t.Fatal("differs")
	}
}

func TestClashNeverOverwritesWithoutAnAnswer(t *testing.T) {
	for _, move := range []bool{false, true} {
		a, b := two(t)
		s, d := put(t, filepath.Join(a, "f.tar.gz"), "new"), put(t, filepath.Join(b, "f.tar.gz"), "old")
		run := func(j *Job) Result {
			if move {
				return j.Move(t.Context(), []string{s}, b)
			}
			return j.Copy(t.Context(), []string{s}, b)
		}
		if r := run(&Job{}); r.Skipped != 1 || len(r.Made) != 0 || body(t, d) != "old" || body(t, s) != "new" {
			t.Fatalf("%+v", r)
		}
		n := 0
		if r := run(&Job{Ask: picks(Choice{Do: Stop}, &n)}); !r.Cancelled || body(t, d) != "old" || body(t, s) != "new" {
			t.Fatalf("%+v", r)
		}
		if r := run(&Job{Ask: picks(Choice{Do: Both}, &n)}); len(r.Made) != 1 || body(t, d) != "old" || body(t, filepath.Join(b, "f (2).tar.gz")) != "new" {
			t.Fatalf("%+v", r)
		}
		put(t, s, "newer")
		if r := run(&Job{Ask: picks(Choice{Do: Replace}, &n)}); len(r.Failed) > 0 || body(t, d) != "newer" {
			t.Fatalf("%+v", r)
		}
		noParts(t, b)
	}
}

func TestAnswerForAllIsAskedOnce(t *testing.T) {
	a, b := two(t)
	var src []string
	for _, n := range []string{"1", "2", "3"} {
		src = append(src, put(t, filepath.Join(a, n), "new"))
		put(t, filepath.Join(b, n), "old")
	}
	n := 0
	(&Job{Ask: picks(Choice{Do: Replace, All: true}, &n)}).Copy(t.Context(), src, b)
	if n != 1 || body(t, filepath.Join(b, "3")) != "new" {
		t.Fatal(n)
	}
}

func TestAFolderNeverReplacesAFileNorTheOtherWay(t *testing.T) {
	a, b := two(t)
	put(t, filepath.Join(a, "x", "in"), "1")
	put(t, filepath.Join(b, "x"), "file")
	put(t, filepath.Join(a, "y"), "file")
	put(t, filepath.Join(b, "y", "in"), "1")
	n := 0
	j := &Job{Ask: func(_ context.Context, c Clash) Choice {
		n++
		if c.CanReplace || c.Dir {
			t.Errorf("%+v", c)
		}
		return Choice{Do: Replace, All: true}
	}}
	r := j.Move(t.Context(), []string{filepath.Join(a, "x"), filepath.Join(a, "y")}, b)
	if n != 2 || len(r.Failed) != 2 || r.Failed[0].Code != "type" || body(t, filepath.Join(b, "x")) != "file" || body(t, filepath.Join(b, "y", "in")) != "1" {
		t.Fatalf("%d %+v", n, r)
	}
}

func TestFoldersMerge(t *testing.T) {
	for _, mode := range []string{"copy", "move", "across"} {
		a, b := two(t)
		put(t, filepath.Join(a, "d", "same"), "new")
		put(t, filepath.Join(a, "d", "sub", "only"), "1")
		put(t, filepath.Join(b, "d", "same"), "old")
		put(t, filepath.Join(b, "d", "keep"), "k")
		j := &Job{}
		if mode == "across" {
			j = across()
		}
		j.Ask = func(_ context.Context, c Clash) Choice {
			if c.Dir {
				return Choice{Do: Replace}
			}
			return Choice{Do: Skip}
		}
		do := j.Move
		if mode == "copy" {
			do = j.Copy
		}
		r := do(t.Context(), []string{filepath.Join(a, "d")}, b)
		if len(r.Failed) > 0 || r.Skipped != 1 || body(t, filepath.Join(b, "d", "same")) != "old" || body(t, filepath.Join(b, "d", "keep")) != "k" || body(t, filepath.Join(b, "d", "sub", "only")) != "1" {
			t.Fatalf("%s %+v", mode, r)
		}
		if body(t, filepath.Join(a, "d", "same")) != "new" {
			t.Fatal("a skipped file must stay")
		}
		if mode != "copy" {
			gone(t, filepath.Join(a, "d", "sub"))
		}
	}
}

func TestCopyInTheSameFolderMakesASecondOneAndMoveDoesNothing(t *testing.T) {
	a, _ := two(t)
	f := put(t, filepath.Join(a, "f.txt"), "1")
	alias := filepath.Join(filepath.Dir(a), "alias")
	_ = os.Symlink(a, alias)
	if r := (&Job{}).Copy(t.Context(), []string{f}, alias); len(r.Made) != 1 || body(t, filepath.Join(a, "f (2).txt")) != "1" {
		t.Fatalf("%+v", r)
	}
	if r := (&Job{Ask: picks(Choice{Do: Replace}, new(int))}).Move(t.Context(), []string{f}, alias); len(r.Failed) > 0 || body(t, f) != "1" {
		t.Fatalf("%+v", r)
	}
}

func TestAFolderDoesNotGoIntoItself(t *testing.T) {
	a, b := two(t)
	in := filepath.Join(a, "d", "deep")
	put(t, filepath.Join(in, "f"), "1")
	_ = os.Symlink(in, filepath.Join(b, "way"))
	for _, dst := range []string{in, filepath.Join(a, "d"), filepath.Join(b, "way")} {
		for _, r := range []Result{(&Job{}).Copy(t.Context(), []string{filepath.Join(a, "d")}, dst), across().Move(t.Context(), []string{filepath.Join(a, "d")}, dst)} {
			if len(r.Failed) != 1 || r.Failed[0].Code != "inside" {
				t.Fatalf("%s: %+v", dst, r)
			}
		}
	}
}

func TestTheSameFileUnderTwoNamesIsLeftAlone(t *testing.T) {
	a, b := two(t)
	f := put(t, filepath.Join(a, "f"), "1")
	if err := os.Link(f, filepath.Join(b, "f")); err != nil {
		t.Skip(err)
	}
	r := (&Job{Ask: picks(Choice{Do: Replace}, new(int))}).Move(t.Context(), []string{f}, b)
	if len(r.Failed) != 1 || r.Failed[0].Code != "same" || body(t, f) != "1" {
		t.Fatalf("%+v", r)
	}
}

func TestMoveAcrossDisksDeletesOnlyAfterEverythingIsThere(t *testing.T) {
	a, b := two(t)
	put(t, filepath.Join(a, "d", "1"), "one")
	put(t, filepath.Join(a, "d", "s", "2"), "two")
	_ = os.Symlink("1", filepath.Join(a, "d", "l"))
	r := across().Move(t.Context(), []string{filepath.Join(a, "d")}, b)
	if len(r.Failed) > 0 || len(r.Made) != 1 || body(t, filepath.Join(b, "d", "s", "2")) != "two" || body(t, filepath.Join(b, "d", "l")) != "one" {
		t.Fatalf("%+v", r)
	}
	gone(t, filepath.Join(a, "d"))

	put(t, filepath.Join(a, "e", "1"), "one")
	if err := unix.Mkfifo(filepath.Join(a, "e", "2"), 0o600); err != nil {
		t.Fatal(err)
	}
	r = across().Move(t.Context(), []string{filepath.Join(a, "e")}, b)
	if len(r.Failed) != 2 || r.Failed[0].Code != "special" || r.Failed[1].Code != "kept" || body(t, filepath.Join(a, "e", "1")) != "one" {
		t.Fatalf("%+v", r)
	}
}

func TestMoveAcrossDisksKeepsAFileThatChangedMeanwhile(t *testing.T) {
	a, b := two(t)
	f := put(t, filepath.Join(a, "d", "1"), "one")
	put(t, filepath.Join(a, "d", "2"), "two")
	j := across()
	j.Report = func(p Progress) {
		if p.Name == "2" {
			_ = os.WriteFile(f, []byte("one, longer"), 0o644)
		}
	}
	r := j.Move(t.Context(), []string{filepath.Join(a, "d")}, b)
	if len(r.Failed) != 1 || r.Failed[0].Code != "kept" || body(t, f) != "one, longer" {
		t.Fatalf("%+v", r)
	}
	put(t, f, "one")
	j = across()
	j.Report = func(p Progress) {
		if p.Bytes > 0 && p.Files == 0 {
			_ = os.WriteFile(f, []byte("one, longer"), 0o644)
		}
	}
	r = j.Move(t.Context(), []string{f}, b)
	if len(r.Failed) != 1 || r.Failed[0].Code != "changed" || body(t, f) != "one, longer" {
		t.Fatalf("%+v", r)
	}
	gone(t, filepath.Join(b, "1"))
}

func TestMoveAcrossDisksKeepsTheSourceWhenItsCopyWentAwayOrChanged(t *testing.T) {
	spoil := map[string]func(t *testing.T, copy string){
		"removed": func(t *testing.T, copy string) { must(t, os.Remove(copy)) },
		"rewritten in place, same size and time": func(t *testing.T, copy string) {
			fi, err := os.Stat(copy)
			must(t, err)
			must(t, os.WriteFile(copy, []byte("ONE"), 0o644))
			must(t, os.Chtimes(copy, fi.ModTime(), fi.ModTime()))
		},
		"link replaced": func(t *testing.T, copy string) {
			must(t, os.Remove(copy))
			must(t, os.Symlink("elsewhere", copy))
		},
	}
	for what, do := range spoil {
		t.Run(what, func(t *testing.T) {
			a, b := two(t)
			put(t, filepath.Join(a, "d", "x2"), "two")
			first := "1"
			if what == "link replaced" {
				first = "l"
				if err := os.Symlink("x2", filepath.Join(a, "d", "l")); err != nil {
					t.Fatal(err)
				}
			} else {
				put(t, filepath.Join(a, "d", "1"), "one")
			}
			j := across()
			done := false
			j.Report = func(p Progress) {
				if p.Name == "x2" && !done {
					done = true
					do(t, filepath.Join(b, "d", first))
				}
			}
			r := j.Move(t.Context(), []string{filepath.Join(a, "d")}, b)
			if _, err := os.Lstat(filepath.Join(a, "d", first)); err != nil {
				t.Fatalf("source of %s lost: %v %+v", first, err, r)
			}
			if len(r.Failed) != 1 || r.Failed[0].Code != "kept" {
				t.Fatalf("%+v", r)
			}
		})
	}
}

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func renumber(t *testing.T, p string) {
	t.Helper()
	fi, err := os.Stat(p)
	must(t, err)
	b, err := os.ReadFile(p)
	must(t, err)
	twin := p + ".twin"
	must(t, os.WriteFile(twin, b, fi.Mode()))
	must(t, os.Chtimes(twin, fi.ModTime(), fi.ModTime()))
	must(t, os.Rename(twin, p))
}

func TestMoveAcrossDisksKeepsTheSourceWhenTheCopyIsSwappedRightAfterItLands(t *testing.T) {
	a, b := two(t)
	put(t, filepath.Join(a, "d", "1"), "one")
	put(t, filepath.Join(a, "d", "2"), "two")
	j := across()
	j.landed = func(to string) {
		if filepath.Base(to) == "1" {
			must(t, os.Remove(to))
			must(t, os.WriteFile(to, []byte("xyz"), 0o644))
		}
	}
	r := j.Move(t.Context(), []string{filepath.Join(a, "d")}, b)
	if body(t, filepath.Join(a, "d", "1")) != "one" || len(r.Failed) != 1 || r.Failed[0].Code != "kept" {
		t.Fatalf("%+v", r)
	}
}

func TestMoveAcrossDisksKeepsAnEmptyFolderWhoseCopyWentAway(t *testing.T) {
	a, b := two(t)
	must(t, os.MkdirAll(filepath.Join(a, "d", "e"), 0o755))
	put(t, filepath.Join(a, "d", "x2"), "two")
	j := across()
	j.Report = func(p Progress) {
		if p.Name == "x2" {
			_ = os.Remove(filepath.Join(b, "d", "e"))
		}
	}
	r := j.Move(t.Context(), []string{filepath.Join(a, "d")}, b)
	if fi, err := os.Stat(filepath.Join(a, "d", "e")); err != nil || !fi.IsDir() {
		t.Fatalf("the empty folder was lost: %v %+v", err, r)
	}
	if len(r.Failed) != 1 || r.Failed[0].Code != "kept" {
		t.Fatalf("%+v", r)
	}
}

func TestMoveAcrossDisksTrustsTheSameBytesWhenTheCopyIsRenumbered(t *testing.T) {
	a, b := two(t)
	put(t, filepath.Join(a, "d", "1"), "one")
	put(t, filepath.Join(a, "d", "x2"), "two")
	must(t, os.Symlink("x2", filepath.Join(a, "d", "l")))
	j := across()
	done := false
	j.Report = func(p Progress) {
		if p.Name == "x2" && !done {
			done = true
			renumber(t, filepath.Join(b, "d", "1"))
		}
	}
	r := j.Move(t.Context(), []string{filepath.Join(a, "d")}, b)
	if len(r.Failed) > 0 || body(t, filepath.Join(b, "d", "1")) != "one" {
		t.Fatalf("%+v", r)
	}
	gone(t, filepath.Join(a, "d"))
}

func TestMoveAcrossDisksTrustsTheSameBytesWhenAUSBSourceIsRenumbered(t *testing.T) {
	was := renumbers
	renumbers = func(string) bool { return true }
	defer func() { renumbers = was }()
	a, b := two(t)
	put(t, filepath.Join(a, "d", "1"), "one")
	put(t, filepath.Join(a, "d", "x2"), "two")
	j := across()
	done := false
	j.Report = func(p Progress) {
		if p.Name == "x2" && !done {
			done = true
			renumber(t, filepath.Join(a, "d", "1"))
		}
	}
	r := j.Move(t.Context(), []string{filepath.Join(a, "d")}, b)
	if len(r.Failed) > 0 || body(t, filepath.Join(b, "d", "1")) != "one" {
		t.Fatalf("%+v", r)
	}
	gone(t, filepath.Join(a, "d"))
}

func TestMoveAcrossDisksKeepsASourceRewrittenInPlaceWithItsTimeRestored(t *testing.T) {
	a, b := two(t)
	f := put(t, filepath.Join(a, "d", "1"), "one")
	put(t, filepath.Join(a, "d", "x2"), "two")
	j := across()
	done := false
	j.Report = func(p Progress) {
		if p.Name == "x2" && !done {
			done = true
			fi, err := os.Stat(f)
			must(t, err)
			must(t, os.WriteFile(f, []byte("ONE"), 0o644))
			must(t, os.Chtimes(f, fi.ModTime(), fi.ModTime()))
		}
	}
	r := j.Move(t.Context(), []string{filepath.Join(a, "d")}, b)
	if body(t, f) != "ONE" || len(r.Failed) != 1 || r.Failed[0].Code != "kept" {
		t.Fatalf("%+v", r)
	}
}

func TestMoveAcrossDisksKeepsASourceSwappedForTheSameBytes(t *testing.T) {
	a, b := two(t)
	put(t, filepath.Join(a, "d", "1"), "one")
	put(t, filepath.Join(a, "d", "x2"), "two")
	j := across()
	done := false
	j.Report = func(p Progress) {
		if p.Name == "x2" && !done {
			done = true
			renumber(t, filepath.Join(a, "d", "1"))
		}
	}
	r := j.Move(t.Context(), []string{filepath.Join(a, "d")}, b)
	if body(t, filepath.Join(a, "d", "1")) != "one" || len(r.Failed) != 1 || r.Failed[0].Code != "kept" {
		t.Fatalf("%+v", r)
	}
}

func noMark(t *testing.T, p string) {
	t.Helper()
	if _, err := unix.Lgetxattr(p, markAttr, make([]byte, 256)); err != unix.ENODATA {
		t.Errorf("%s still carries the mark: %v", filepath.Base(p), err)
	}
}

func TestReadOnlyFilesCopyAndMoveAndLoseTheMark(t *testing.T) {
	for _, mode := range []fs.FileMode{0o444, 0o400} {
		for _, move := range []bool{false, true} {
			a, b := two(t)
			f := put(t, filepath.Join(a, "r"), "read only")
			must(t, os.Chmod(f, mode))
			var r Result
			if move {
				r = across().Move(t.Context(), []string{f}, b)
			} else {
				r = (&Job{}).Copy(t.Context(), []string{f}, b)
			}
			to := filepath.Join(b, "r")
			fi, err := os.Stat(to)
			if len(r.Failed) > 0 || err != nil || fi.Mode().Perm() != mode || body(t, to) != "read only" {
				t.Fatalf("%o move=%v: %+v %v", mode, move, r, err)
			}
			noMark(t, to)
		}
	}
}

func TestNoMarkWithoutALock(t *testing.T) {
	was := lockPart
	lockPart = func(int) error { return unix.EWOULDBLOCK }
	defer func() { lockPart = was }()
	d := t.TempDir()
	f, err := newPart(d)
	must(t, err)
	defer f.Close()
	noMark(t, f.Name())
	g, err := NewPartDir(d)
	must(t, err)
	defer g.Close()
	noMark(t, g.Name())
}

func TestNoMarkWithoutAMachineID(t *testing.T) {
	was := machine
	machine = func() string { return "" }
	defer func() { machine = was }()
	f, err := newPart(t.TempDir())
	must(t, err)
	defer f.Close()
	noMark(t, f.Name())
}

func TestAMarkFromAnotherFilesystemIsNotOurs(t *testing.T) {
	p := leftover(t, t.TempDir())
	fi, err := os.Lstat(p)
	must(t, err)
	var sf unix.Statfs_t
	must(t, unix.Statfs(p, &sf))
	ino := strconv.FormatUint(fi.Sys().(*syscall.Stat_t).Ino, 10)
	fsid := fmt.Sprintf("%08x%08x", uint32(sf.Fsid.Val[0]), uint32(sf.Fsid.Val[1]))
	buf := make([]byte, 256)
	n, err := unix.Lgetxattr(p, markAttr, buf)
	must(t, err)
	if want := machine() + ":" + fsid + ":" + ino; string(buf[:n]) != want {
		t.Fatalf("mark %q, want %q", buf[:n], want)
	}
	must(t, unix.Lsetxattr(p, markAttr, []byte(machine()+":0123456789abcdef:"+ino), 0))
	if Marked(p) {
		t.Error("a mark made on another filesystem was taken as ours")
	}
}

func TestMoveAcrossDisksKeepsALinkWhoseCopyIsSwappedRightAfterItLands(t *testing.T) {
	a, b := two(t)
	put(t, filepath.Join(a, "d", "x2"), "two")
	must(t, os.Symlink("x2", filepath.Join(a, "d", "l")))
	j := across()
	j.landed = func(to string) {
		if filepath.Base(to) == "l" {
			must(t, os.Remove(to))
			must(t, os.Symlink("elsewhere", to))
		}
	}
	r := j.Move(t.Context(), []string{filepath.Join(a, "d")}, b)
	if got, err := os.Readlink(filepath.Join(a, "d", "l")); err != nil || got != "x2" || len(r.Failed) != 1 || r.Failed[0].Code != "kept" {
		t.Fatalf("%v %+v", err, r)
	}
}

func TestSameBytesStopsWhenCancelled(t *testing.T) {
	d := t.TempDir()
	x := put(t, filepath.Join(d, "x"), "same")
	y := put(t, filepath.Join(d, "y"), "same")
	fx, _ := os.Lstat(x)
	fy, _ := os.Lstat(y)
	if !sameBytes(t.Context(), x, y, fx, fy) {
		t.Fatal("equal files told apart")
	}
	done, stop := context.WithCancel(t.Context())
	stop()
	if sameBytes(done, x, y, fx, fy) {
		t.Error("a stopped job still compared")
	}
}

func TestAMachineWithNoIDOfItsOwnGoesByThisBoot(t *testing.T) {
	d := t.TempDir()
	boot := put(t, filepath.Join(d, "boot"), "b00t\n")
	for _, own := range []string{"", "\n", "uninitialized\n"} {
		if got := machineFrom(put(t, filepath.Join(d, "own"), own), boot); got != "b00t" {
			t.Errorf("%q: %q", own, got)
		}
	}
	if got := machineFrom(filepath.Join(d, "none"), boot); got != "b00t" {
		t.Errorf("missing: %q", got)
	}
	if got := machineFrom(put(t, filepath.Join(d, "own"), "m1\n"), boot); got != "m1" {
		t.Errorf("own: %q", got)
	}
	if got := machineFrom(filepath.Join(d, "none")); got != "" {
		t.Errorf("nothing: %q", got)
	}
}

func leftover(t *testing.T, dir string) string {
	t.Helper()
	f, err := newPart(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if _, err := unix.Fgetxattr(int(f.Fd()), markAttr, make([]byte, 256)); err != nil {
		t.Skip("no user xattrs here: ", err)
	}
	return f.Name()
}

func TestSweepTakesOnlyItsOwnLeftovers(t *testing.T) {
	a, b := two(t)
	stale := leftover(t, b)
	alike := put(t, filepath.Join(b, partPrefix+"0123456789abcdef"), "mine")
	copied := put(t, filepath.Join(b, partPrefix+"fedcba9876543210"), "copy")
	buf := make([]byte, 256)
	n, err := unix.Lgetxattr(stale, markAttr, buf)
	if err != nil {
		t.Fatal(err)
	}
	if err := unix.Lsetxattr(copied, markAttr, buf[:n], 0); err != nil {
		t.Fatal(err)
	}
	foreign := put(t, filepath.Join(b, partPrefix+"00000000000000ff"), "other machine")
	fi, _ := os.Lstat(foreign)
	ino := fi.Sys().(*syscall.Stat_t).Ino
	if err := unix.Lsetxattr(foreign, markAttr, []byte("not-this-machine:"+strconv.FormatUint(ino, 10)), 0); err != nil {
		t.Fatal(err)
	}
	r := (&Job{}).Copy(t.Context(), []string{put(t, filepath.Join(a, "f"), "f")}, b)
	if len(r.Failed) > 0 {
		t.Fatalf("%+v", r)
	}
	gone(t, stale)
	for _, p := range []string{alike, copied, foreign} {
		if _, err := os.Lstat(p); err != nil {
			t.Errorf("a file that only looks like a leftover went away: %s", filepath.Base(p))
		}
	}
	if _, err := unix.Lgetxattr(filepath.Join(b, "f"), markAttr, buf); err != unix.ENODATA {
		t.Errorf("the copy still carries the mark: %v", err)
	}
}

func TestSweepDirsTakesOnlyItsOwnLeftovers(t *testing.T) {
	_, b := two(t)
	leftover(t, b)
	old := time.Now().Add(-time.Hour)
	alike := filepath.Join(b, partPrefix+"0123456789abcdef")
	put(t, filepath.Join(alike, "data"), "keep me")
	_ = os.Chtimes(alike, old, old)
	stale, err := NewPartDir(b)
	if err != nil {
		t.Fatal(err)
	}
	stale.Close()
	_ = os.Chtimes(stale.Name(), old, old)
	fresh, err := NewPartDir(b)
	if err != nil {
		t.Fatal(err)
	}
	defer fresh.Close()
	gone(t, stale.Name())
	if body(t, filepath.Join(alike, "data")) != "keep me" {
		t.Error("a folder that only looks like a leftover lost its data")
	}
}

func TestCancelLeavesTheSourceAndNoHalfFile(t *testing.T) {
	for _, move := range []bool{false, true} {
		a, b := two(t)
		put(t, filepath.Join(a, "d", "1"), strings.Repeat("x", 10<<20))
		put(t, filepath.Join(a, "d", "2"), "two")
		ctx, cancel := context.WithCancel(t.Context())
		j := across()
		j.Report = func(p Progress) {
			if p.Bytes > 0 {
				cancel()
			}
		}
		do := j.Copy
		if move {
			do = j.Move
		}
		r := do(ctx, []string{filepath.Join(a, "d")}, b)
		if !r.Cancelled || len(r.Failed) > 0 || len(body(t, filepath.Join(a, "d", "1"))) != 10<<20 || body(t, filepath.Join(a, "d", "2")) != "two" {
			t.Fatalf("%+v", r)
		}
		gone(t, filepath.Join(b, "d", "1"))
		noParts(t, b)
	}
}

func TestSpecialFilesAreNotReadFrom(t *testing.T) {
	a, b := two(t)
	p := filepath.Join(a, "pipe")
	if err := unix.Mkfifo(p, 0o600); err != nil {
		t.Fatal(err)
	}
	if r := (&Job{}).Copy(t.Context(), []string{p}, b); len(r.Failed) != 1 || r.Failed[0].Code != "special" {
		t.Fatalf("%+v", r)
	}
}

func TestReplaceByALinkReplacesTheLinkNotWhatItPointsTo(t *testing.T) {
	a, b := two(t)
	keep := put(t, filepath.Join(a, "keep"), "keep")
	s := put(t, filepath.Join(a, "f"), "new")
	_ = os.Symlink(keep, filepath.Join(b, "f"))
	(&Job{Ask: picks(Choice{Do: Replace}, new(int))}).Copy(t.Context(), []string{s}, b)
	if body(t, keep) != "keep" || body(t, filepath.Join(b, "f")) != "new" {
		t.Fatal("wrote through the link")
	}
}

func TestRenameAndMkdir(t *testing.T) {
	a, _ := two(t)
	f := put(t, filepath.Join(a, "f"), "1")
	put(t, filepath.Join(a, "g"), "2")
	for _, n := range []string{"", ".", "..", "x/y", "x\x00", strings.Repeat("n", 256)} {
		if _, err := Rename(f, n); Code(err) != "name" {
			t.Errorf("%q: %v", n, err)
		}
	}
	if _, err := Rename(f, "g"); Code(err) != "exists" || body(t, filepath.Join(a, "g")) != "2" {
		t.Fatal(err)
	}
	if p, err := Rename(f, "F"); err != nil || body(t, p) != "1" {
		t.Fatal(err)
	}
	if _, err := Mkdir(a, "g"); Code(err) != "exists" {
		t.Fatal(err)
	}
}

func child(t *testing.T, name string, wrap []string, env ...string) (*exec.Cmd, error) {
	t.Helper()
	argv := append(wrap, os.Args[0], "-test.run=^"+name+"$", "-test.v")
	c := exec.Command(argv[0], argv[1:]...)
	c.Env = append(os.Environ(), env...)
	var out bytes.Buffer
	c.Stdout, c.Stderr = &out, &out
	err := c.Run()
	t.Log(out.String())
	return c, err
}

func TestKilledChild(t *testing.T) {
	src, dst := os.Getenv("KILL_SRC"), os.Getenv("KILL_DST")
	if src == "" {
		t.Skip("run by TestKilledWhileMoving")
	}
	j := across()
	j.Report = func(p Progress) {
		if p.Bytes > 0 {
			_ = syscall.Kill(os.Getpid(), syscall.SIGKILL)
			select {}
		}
	}
	j.Move(t.Context(), []string{src}, dst)
}

func TestKilledWhileMoving(t *testing.T) {
	a, b := two(t)
	f := put(t, filepath.Join(a, "f"), "whole")
	c, err := child(t, "TestKilledChild", nil, "KILL_SRC="+f, "KILL_DST="+b)
	if err == nil || c.ProcessState.Sys().(syscall.WaitStatus).Signal() != syscall.SIGKILL {
		t.Fatal(err)
	}
	if body(t, f) != "whole" {
		t.Fatal("source lost")
	}
	gone(t, filepath.Join(b, "f"))
	(&Job{}).Copy(t.Context(), []string{f}, b)
	if body(t, filepath.Join(b, "f")) != "whole" {
		t.Fatal("second try")
	}
	noParts(t, b)
}

func TestSweepKeepsAPartInUseAndOtherFiles(t *testing.T) {
	_, b := two(t)
	f, err := newPart(b)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	put(t, filepath.Join(b, partPrefix+"mine"), "1")
	stale := leftover(t, b)
	sweep(b)
	gone(t, stale)
	body(t, f.Name())
	body(t, filepath.Join(b, partPrefix+"mine"))
}

func TestFullDiskChild(t *testing.T) {
	src, dst := os.Getenv("FULL_SRC"), os.Getenv("FULL_DST")
	if src == "" {
		t.Skip("run by TestFullDisk")
	}
	if err := unix.Mount("tmpfs", dst, "tmpfs", 0, "size=1m"); err != nil {
		t.Skip("no private mount here: ", err)
	}
	r := (&Job{}).Move(t.Context(), []string{src}, dst)
	if len(r.Failed) != 1 || r.Failed[0].Code != "space" || r.Cancelled {
		t.Fatalf("%+v", r)
	}
	if len(body(t, filepath.Join(src, "1"))) != 100<<10 || len(body(t, filepath.Join(src, "2"))) != 4<<20 || body(t, filepath.Join(src, "3")) != "3" {
		t.Fatal("source touched")
	}
	gone(t, filepath.Join(dst, "d", "2"))
	noParts(t, dst)
	t.Log("full disk seen")
}

func TestFullDisk(t *testing.T) {
	a, b := two(t)
	put(t, filepath.Join(a, "d", "1"), strings.Repeat("1", 100<<10))
	put(t, filepath.Join(a, "d", "2"), strings.Repeat("2", 4<<20))
	put(t, filepath.Join(a, "d", "3"), "3")
	if exec.Command("unshare", "-rm", "true").Run() != nil {
		t.Skip("no user namespace")
	}
	if _, err := child(t, "TestFullDiskChild", []string{"unshare", "-rm"}, "FULL_SRC="+filepath.Join(a, "d"), "FULL_DST="+b); err != nil {
		t.Fatal(err)
	}
}

func TestCopyIsNotDoneUntilTheDiskHasIt(t *testing.T) {
	a, b := two(t)
	one, clash, free := put(t, filepath.Join(a, "1"), "1"), put(t, filepath.Join(a, "2"), "2"), put(t, filepath.Join(a, "d", "3"), "3")
	put(t, filepath.Join(b, "2"), "old")
	var seen int
	j := &Job{Ask: picks(Choice{Do: Skip}, &seen), flush: func(int) error { return unix.EIO }}
	r := j.Copy(t.Context(), []string{one, clash, filepath.Dir(free)}, b)
	if len(r.Made) != 0 || len(r.Failed) != 2 || r.Failed[0] != (Failure{one, "device"}) || r.Failed[1] != (Failure{filepath.Dir(free), "device"}) || r.Skipped != 1 {
		t.Fatalf("a pulled drive was reported as copied: %+v", r)
	}
	for _, no := range []error{nil, unix.ENOSYS, unix.EOPNOTSUPP, unix.EINVAL} {
		_, c := two(t)
		if r := (&Job{flush: func(int) error { return no }}).Copy(t.Context(), []string{one}, c); len(r.Made) != 1 || len(r.Failed) != 0 {
			t.Fatalf("%v: %+v", no, r)
		}
	}
}

func TestAMergedFolderWithASkippedFileStillReportsALostDrive(t *testing.T) {
	a, b := two(t)
	put(t, filepath.Join(a, "d", "clash"), "new")
	put(t, filepath.Join(a, "d", "other"), "other")
	put(t, filepath.Join(a, "only", "clash"), "new")
	if err := os.Mkdir(filepath.Join(a, "empty"), 0o755); err != nil {
		t.Fatal(err)
	}
	put(t, filepath.Join(b, "d", "clash"), "old")
	put(t, filepath.Join(b, "only", "clash"), "old")
	ask := func(_ context.Context, c Clash) Choice {
		if c.Dir {
			return Choice{Do: Replace}
		}
		return Choice{Do: Skip}
	}
	j := &Job{Ask: ask, flush: func(int) error { return unix.EIO }}
	r := j.Copy(t.Context(), []string{filepath.Join(a, "d"), filepath.Join(a, "only"), filepath.Join(a, "empty")}, b)
	want := []Failure{{filepath.Join(a, "d"), "device"}, {filepath.Join(a, "empty"), "device"}}
	if !slices.Equal(r.Failed, want) || len(r.Made) != 0 || r.Skipped != 2 {
		t.Fatalf("%+v", r)
	}
}

func TestUSBIsFoundThroughPartitionsAndEncryption(t *testing.T) {
	sys := t.TempDir()
	link := func(to, at string) {
		t.Helper()
		if err := os.MkdirAll(filepath.Join(sys, to), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.MkdirAll(filepath.Dir(filepath.Join(sys, at)), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.Symlink(filepath.Join(sys, to), filepath.Join(sys, at)); err != nil {
			t.Fatal(err)
		}
	}
	link("devices/pci0/usb2/2-1/block/sdb/sdb1", "dev/block/8:17")
	link("devices/pci0/nvme/nvme0n1/p2", "dev/block/259:2")
	link("devices/virtual/block/dm-0", "dev/block/253:0")
	link("devices/virtual/block/dm-1", "dev/block/253:1")
	link("devices/pci0/usb2/2-1/block/sdb/sdb2", "devices/virtual/block/dm-0/slaves/sdb2")
	link("devices/pci0/nvme/nvme0n1/p3", "devices/virtual/block/dm-1/slaves/nvme0n1p3")
	for dev, want := range map[string]bool{"8:17": true, "259:2": false, "253:0": true, "253:1": false, "0:40": false} {
		if got := overUSB(filepath.Join(sys, "dev/block", dev), 4); got != want {
			t.Errorf("%s: %v", dev, got)
		}
	}
}

func TestTheDriveOfAFolderIsFoundWhenItsNumberIsNotADrive(t *testing.T) {
	table := `43 1 0:35 /@ / rw,noatime shared:1 - btrfs /dev/nvme0n1p2 rw
58 43 0:57 / /run/media/an/A\\040B rw shared:153 - btrfs /dev/sdb1 rw
59 58 0:58 / /run/media/an/A\\040B/in rw - btrfs /dev/sdc1 rw
60 43 0:96 / /home/an/OneDrive rw - fuse.onedrive sell-onedrive rw
61 43 0:99 / /run/media/an/twice rw - btrfs /dev/sdd1 rw
62 61 0:98 / /run/media/an/twice rw - btrfs /dev/sde1 rw
bad line`
	table = strings.ReplaceAll(table, `\\`, `\`)
	for dir, want := range map[string]string{
		"/home/an": "/dev/nvme0n1p2", "/run/media/an/A B": "/dev/sdb1", "/run/media/an/A B/x/y": "/dev/sdb1",
		"/run/media/an/A B/in/x": "/dev/sdc1", "/run/media/an/A B2": "/dev/nvme0n1p2",
		"/home/an/OneDrive/x": "", "/run/media/an/twice": "/dev/sde1",
	} {
		if got := sourceOf(table, dir); got != want {
			t.Errorf("%s: %q", dir, got)
		}
	}
}

func TestABigFileGetsItsNameOnAUSBDriveOnlyOnceItIsThere(t *testing.T) {
	a, _ := two(t)
	big := put(t, filepath.Join(a, "big"), strings.Repeat("b", settleFrom))
	small := put(t, filepath.Join(a, "small"), "s")
	for _, loose := range []bool{true, false} {
		_, b := two(t)
		j := &Job{loose: func(string) bool { return loose }, settle: func(*os.File) error { return unix.EIO }}
		r := j.Copy(t.Context(), []string{small, big}, b)
		if want := map[bool]int{true: 1, false: 2}[loose]; len(r.Made) != want || body(t, filepath.Join(b, "small")) != "s" {
			t.Fatalf("loose %v: %+v", loose, r)
		}
		if loose {
			gone(t, filepath.Join(b, "big"))
		}
		noParts(t, b)
	}
}

func TestMoveCanGiveEachItemItsOwnName(t *testing.T) {
	a, b := t.TempDir(), t.TempDir()
	src := filepath.Join(a, "x (2).txt")
	must(t, os.WriteFile(src, []byte("mine"), 0o600))
	must(t, os.WriteFile(filepath.Join(b, "x (2).txt"), []byte("other"), 0o600))
	r := (&Job{Names: map[string]string{src: "x.txt"}}).Move(t.Context(), []string{src}, b)
	if len(r.Failed) > 0 || len(r.Made) != 1 || r.Made[0].To != filepath.Join(b, "x.txt") {
		t.Fatalf("%+v", r)
	}
	if body(t, filepath.Join(b, "x.txt")) != "mine" || body(t, filepath.Join(b, "x (2).txt")) != "other" {
		t.Fatal("the other file was touched")
	}
	src = filepath.Join(a, "y (2).txt")
	must(t, os.WriteFile(src, []byte("mine"), 0o600))
	must(t, os.WriteFile(filepath.Join(b, "y.txt"), []byte("taken"), 0o600))
	var asked int
	r = (&Job{Names: map[string]string{src: "y.txt"}, Ask: picks(Choice{Do: Both}, &asked)}).Move(t.Context(), []string{src}, b)
	if asked != 1 || len(r.Made) != 1 || body(t, filepath.Join(b, "y.txt")) != "taken" || body(t, r.Made[0].To) != "mine" {
		t.Fatalf("%+v asked %d", r, asked)
	}
}

func watched(j *Job) *[]Progress {
	seen := &[]Progress{}
	j.Report = func(p Progress) { *seen = append(*seen, p) }
	return seen
}

func TestMoveAcrossDisksKnowsTheWholeAmountFromTheStart(t *testing.T) {
	from, to := t.TempDir(), t.TempDir()
	src := []string{}
	for _, n := range []string{"a", "b", "c"} {
		p := filepath.Join(from, n)
		if err := os.WriteFile(p, make([]byte, 1000), 0o600); err != nil {
			t.Fatal(err)
		}
		src = append(src, p)
	}
	j := &Job{crossed: func(string, string) error { return unix.EXDEV }, apart: func(string, string) bool { return true }}
	seen := watched(j)
	if r := j.Move(context.Background(), src, to); len(r.Failed) > 0 {
		t.Fatal(r.Failed)
	}
	for _, p := range *seen {
		if p.AllBytes != 3000 || p.AllFiles != 3 {
			t.Fatalf("the total moved while the job ran: %+v", p)
		}
	}
	if last := (*seen)[len(*seen)-1]; last.Bytes != 3000 || last.Files != 3 {
		t.Fatalf("%+v", last)
	}
}

func TestSkippedItemsLeaveTheTotal(t *testing.T) {
	from, to := t.TempDir(), t.TempDir()
	for _, p := range []string{filepath.Join(from, "a"), filepath.Join(to, "a"), filepath.Join(from, "b")} {
		if err := os.WriteFile(p, make([]byte, 1000), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	j := &Job{Ask: func(context.Context, Clash) Choice { return Choice{Do: Skip} }}
	seen := watched(j)
	j.Copy(context.Background(), []string{filepath.Join(from, "a"), filepath.Join(from, "b")}, to)
	if last := (*seen)[len(*seen)-1]; last.Bytes != last.AllBytes || last.AllBytes != 1000 || last.AllFiles != 1 {
		t.Fatalf("%+v", last)
	}
}

func TestTheLastWriteToTheDiskIsTold(t *testing.T) {
	from, to := t.TempDir(), t.TempDir()
	p := filepath.Join(from, "a")
	if err := os.WriteFile(p, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	told := false
	j := &Job{}
	seen := watched(j)
	j.flush = func(int) error {
		told = (*seen)[len(*seen)-1].Flushing
		return nil
	}
	j.Copy(context.Background(), []string{p}, to)
	if !told {
		t.Fatal("nobody knew that the disk was still writing")
	}
}

func TestCancelRightBeforeTheRenameLeavesBothFiles(t *testing.T) {
	for _, pick := range []string{Replace, Both} {
		a, b := two(t)
		src, old := put(t, filepath.Join(a, "n"), "new"), put(t, filepath.Join(b, "n"), "old")
		ctx, cancel := context.WithCancel(t.Context())
		j := &Job{Ask: picks(Choice{Do: pick}, new(int)), Report: func(Progress) { cancel() }}
		r := j.Move(ctx, []string{src}, b)
		if !r.Cancelled || len(r.Made) > 0 || body(t, src) != "new" || body(t, old) != "old" {
			t.Fatalf("%s: %+v", pick, r)
		}
		gone(t, filepath.Join(b, "n (2)"))
	}
}
