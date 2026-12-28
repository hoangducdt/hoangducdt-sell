package archive

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"context"
	"golang.org/x/sys/unix"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"

	"sell-files/internal/ops"
)

func need(t *testing.T, tools ...string) {
	t.Helper()
	for _, x := range tools {
		if _, err := exec.LookPath(x); err != nil {
			t.Skip("no " + x)
		}
	}
	if exec.Command("bwrap", "--unshare-all", "--ro-bind", "/", "/", "/usr/bin/true").Run() != nil {
		t.Skip("bwrap cannot run here")
	}
}

func put(t *testing.T, p, text string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
}

func names(t *testing.T, dir string) string {
	t.Helper()
	var out []string
	_ = filepath.WalkDir(dir, func(p string, d fs.DirEntry, _ error) error {
		if p != dir {
			r, _ := filepath.Rel(dir, p)
			out = append(out, r)
		}
		return nil
	})
	return strings.Join(out, " ")
}

func codes(r ops.Result) string {
	var out []string
	for _, f := range r.Failed {
		out = append(out, filepath.Base(f.Path)+":"+f.Code)
	}
	return strings.Join(out, " ")
}

func source(t *testing.T, dir string) string {
	t.Helper()
	d := filepath.Join(dir, "ảnh đẹp")
	put(t, filepath.Join(d, "a.txt"), "hello")
	put(t, filepath.Join(d, "sâu/tệp -x.txt"), strings.Repeat("Việt\n", 50000))
	put(t, filepath.Join(d, "run.sh"), "#!/bin/sh\n")
	if err := os.Chmod(filepath.Join(d, "run.sh"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink("sâu/tệp -x.txt", filepath.Join(d, "link")); err != nil {
		t.Fatal(err)
	}
	return d
}

func TestRoundTripEveryFormat(t *testing.T) {
	need(t, "bwrap", "bsdtar")
	for ext := range formats {
		for _, pass := range []string{"", "mật khẩu"} {
			if pass != "" && !formats[ext].lock {
				continue
			}
			t.Run(ext+pass, func(t *testing.T) {
				dir, to := t.TempDir(), t.TempDir()
				d := source(t, dir)
				old := time.Unix(1700000000, 0)
				_ = os.Chtimes(filepath.Join(d, "a.txt"), old, old)
				var last ops.Progress
				r := (&Task{Report: func(p ops.Progress) { last = p }}).Create(context.Background(), []string{d}, dir, "gói", ext, pass)
				if len(r.Made) != 1 || len(r.Failed) != 0 {
					t.Fatalf("create %+v", r)
				}
				if check := map[string][]string{".zip": {"7z", "t", "-p" + pass}, ".7z": {"7z", "t"}, ".tar.gz": {"gzip", "-t"}, ".tar.xz": {"xz", "-t"}, ".tar.zst": {"zstd", "-t"}}[ext]; check != nil {
					if _, err := exec.LookPath(check[0]); err == nil {
						if out, err := exec.Command(check[0], append(check[1:], r.Made[0].To)...).CombinedOutput(); err != nil || strings.Contains(string(out), "after the end") {
							t.Errorf("%s: %s", check[0], out)
						}
					}
				}
				if last.Files != 4 || last.Bytes != last.AllBytes || last.AllFiles != 4 {
					t.Errorf("progress %+v", last)
				}
				if pass != "" {
					for _, p := range []string{"", "sai"} {
						if r := (&Task{}).Extract(context.Background(), r.Made[0].To, to, p); codes(r) != "gói"+ext+":password" {
							t.Errorf("password %q: %q", p, codes(r))
						}
					}
					if got := names(t, to); got != "" {
						t.Errorf("left behind %q", got)
					}
				}
				x := (&Task{}).Extract(context.Background(), r.Made[0].To, to, pass)
				if len(x.Made) != 1 || x.Made[0].To != filepath.Join(to, "ảnh đẹp") || len(x.Failed) != 0 {
					t.Fatalf("extract %+v", x)
				}
				if a, b := names(t, d), names(t, x.Made[0].To); a != b {
					t.Errorf("%q, want %q", b, a)
				}
				big, _ := os.ReadFile(filepath.Join(x.Made[0].To, "sâu/tệp -x.txt"))
				if string(big) != strings.Repeat("Việt\n", 50000) {
					t.Error("text differs")
				}
				if fi, err := os.Stat(filepath.Join(x.Made[0].To, "run.sh")); err != nil || fi.Mode().Perm()&0o100 == 0 && ext != ".7z" {
					t.Errorf("mode %v %v", fi, err)
				}
				if fi, _ := os.Stat(filepath.Join(x.Made[0].To, "a.txt")); !fi.ModTime().Equal(old) {
					t.Errorf("time %v", fi.ModTime())
				}
				again := (&Task{}).Extract(context.Background(), r.Made[0].To, to, pass)
				if len(again.Made) != 1 || again.Made[0].To != filepath.Join(to, "ảnh đẹp (2)") {
					t.Errorf("second time %+v", again)
				}
			})
		}
	}
}

func evil(t *testing.T, file string, list []tar.Header) {
	t.Helper()
	var b bytes.Buffer
	w := tar.NewWriter(&b)
	for _, h := range list {
		body := "x"
		if h.Typeflag != tar.TypeReg {
			body = ""
		}
		h.Size, h.Mode, h.Format = int64(len(body)), 0o6777, tar.FormatPAX
		if err := w.WriteHeader(&h); err != nil {
			t.Fatal(err)
		}
		_, _ = w.Write([]byte(body))
	}
	_ = w.Close()
	put(t, file, b.String())
}

func TestNothingLandsOutside(t *testing.T) {
	need(t, "bwrap", "bsdtar")
	home := t.TempDir()
	to := filepath.Join(home, "to")
	put(t, filepath.Join(home, "keep"), "mine")
	put(t, filepath.Join(to, "beside"), "mine")
	outside := filepath.Join(home, "out")
	if err := os.Mkdir(outside, 0o755); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(home, "evil.tar")
	evil(t, file, []tar.Header{
		{Name: "../keep", Typeflag: tar.TypeReg},
		{Name: "a/../../keep", Typeflag: tar.TypeReg},
		{Name: outside + "/abs", Typeflag: tar.TypeReg},
		{Name: "dir", Typeflag: tar.TypeSymlink, Linkname: outside},
		{Name: "dir/through", Typeflag: tar.TypeReg},
		{Name: "up", Typeflag: tar.TypeSymlink, Linkname: "../out"},
		{Name: "here", Typeflag: tar.TypeSymlink, Linkname: "."},
		{Name: "here/deep", Typeflag: tar.TypeSymlink, Linkname: "../../keep"},
		{Name: "bounce", Typeflag: tar.TypeSymlink, Linkname: "here/../../keep"},
		{Name: "hard", Typeflag: tar.TypeLink, Linkname: "../keep"},
		{Name: "hard2", Typeflag: tar.TypeLink, Linkname: filepath.Join(home, "keep")},
		{Name: "pipe", Typeflag: tar.TypeFifo},
		{Name: "good", Typeflag: tar.TypeReg},
		{Name: "sub/fine", Typeflag: tar.TypeSymlink, Linkname: "../good"},
	})
	r := (&Task{}).Extract(context.Background(), file, to, "")
	if len(r.Made) != 1 || r.Made[0].To != filepath.Join(to, "evil") {
		t.Fatalf("%+v", r)
	}
	if b, _ := os.ReadFile(filepath.Join(home, "keep")); string(b) != "mine" {
		t.Error("a file outside was written")
	}
	if got := names(t, outside); got != "" {
		t.Errorf("outside has %q", got)
	}
	_ = filepath.WalkDir(r.Made[0].To, func(p string, d fs.DirEntry, _ error) error {
		if d.Type()&fs.ModeSymlink != 0 {
			at, err := filepath.EvalSymlinks(p)
			if err == nil && at != r.Made[0].To && !strings.HasPrefix(at, r.Made[0].To+"/") {
				t.Errorf("%s leads to %s", p, at)
			}
		}
		if fi, err := d.Info(); err == nil && fi.Mode()&(fs.ModeSetuid|fs.ModeSetgid) != 0 {
			t.Errorf("%s keeps setuid", p)
		}
		return nil
	})
	if _, err := os.Stat(filepath.Join(r.Made[0].To, "sub/fine")); err != nil {
		t.Error(err)
	}
	if !strings.Contains(codes(r), "pipe:special") || !strings.Contains(codes(r), "up:outside") {
		t.Error(codes(r))
	}
}

func TestInner(t *testing.T) {
	for _, c := range []struct {
		name, target string
		want         bool
	}{{"a", "b", true}, {"a", "../b", false}, {"d/a", "../b", true}, {"d/a", "../../b", false}, {"a", "/b", false}, {"a", "b/../c", false}, {"a", "", false}, {"d/e/a", "./../../b/c", true}} {
		if got := Inner(c.name, c.target); got != c.want {
			t.Errorf("%s -> %s: %v", c.name, c.target, got)
		}
	}
}

func TestManyItemsGoInAFolderNamedAfterTheArchive(t *testing.T) {
	need(t, "bwrap", "bsdtar")
	dir := t.TempDir()
	put(t, filepath.Join(dir, "1"), "1")
	put(t, filepath.Join(dir, "2"), "2")
	r := (&Task{}).Create(context.Background(), []string{filepath.Join(dir, "1"), filepath.Join(dir, "2")}, dir, "hai", ".tar.gz", "")
	x := (&Task{}).Extract(context.Background(), r.Made[0].To, dir, "")
	if len(x.Made) != 1 || x.Made[0].To != filepath.Join(dir, "hai") || names(t, x.Made[0].To) != "1 2" {
		t.Fatalf("%+v %q", x, names(t, dir))
	}
	if fi, _ := os.Stat(x.Made[0].To); fi.Mode().Perm() != 0o777&^umask() {
		t.Errorf("folder mode %v", fi.Mode())
	}
}

func TestOneCompressedFile(t *testing.T) {
	need(t, "bwrap", "bsdcat", "xz")
	dir := t.TempDir()
	put(t, filepath.Join(dir, "nhật ký.log"), "dòng\n")
	if err := exec.Command("xz", filepath.Join(dir, "nhật ký.log")).Run(); err != nil {
		t.Fatal(err)
	}
	r := (&Task{}).Extract(context.Background(), filepath.Join(dir, "nhật ký.log.xz"), dir, "")
	if len(r.Made) != 1 || r.Made[0].To != filepath.Join(dir, "nhật ký.log") {
		t.Fatalf("%+v", r)
	}
	if b, _ := os.ReadFile(r.Made[0].To); string(b) != "dòng\n" {
		t.Errorf("%q", b)
	}
}

func TestBrokenArchives(t *testing.T) {
	need(t, "bwrap", "bsdtar")
	dir := t.TempDir()
	put(t, filepath.Join(dir, "text.zip"), "not an archive at all")
	put(t, filepath.Join(dir, "none.zip"), "")
	if r := (&Task{}).Extract(context.Background(), filepath.Join(dir, "text.zip"), dir, ""); codes(r) != "text.zip:broken" {
		t.Error(codes(r))
	}
	if r := (&Task{}).Extract(context.Background(), filepath.Join(dir, "none.zip"), dir, ""); codes(r) != "none.zip:empty" {
		t.Error(codes(r))
	}
	d := source(t, t.TempDir())
	put(t, filepath.Join(d, "zz"), strings.Repeat("end", 100000))
	r := (&Task{}).Create(context.Background(), []string{d}, dir, "cut", ".tar", "")
	if err := os.Truncate(r.Made[0].To, 400000); err != nil {
		t.Fatal(err)
	}
	to := t.TempDir()
	x := (&Task{}).Extract(context.Background(), r.Made[0].To, to, "")
	if len(x.Made) != 1 || !strings.Contains(codes(x), "cut.tar:broken") {
		t.Errorf("%+v", x)
	}
	if got := names(t, to); !strings.Contains(got, "a.txt") || strings.Contains(got, "zz") {
		t.Errorf("kept %q", got)
	}
}

func TestLockedSevenZip(t *testing.T) {
	need(t, "bwrap", "bsdtar", "7z")
	for _, hide := range []string{"-mhe=off", "-mhe=on"} {
		dir, to := t.TempDir(), t.TempDir()
		d := source(t, dir)
		file := filepath.Join(dir, "p.7z")
		c := exec.Command("7z", "a", "-snl", "-psecret", hide, file, d)
		if out, err := c.CombinedOutput(); err != nil {
			t.Fatal(string(out))
		}
		for _, p := range []string{"", "sai"} {
			if r := (&Task{}).Extract(context.Background(), file, to, p); codes(r) != "p.7z:password" {
				t.Errorf("%s %q: %s", hide, p, codes(r))
			}
		}
		if got := names(t, to); got != "" {
			t.Errorf("left %q", got)
		}
		r := (&Task{}).Extract(context.Background(), file, to, "secret")
		if len(r.Made) != 1 || len(r.Failed) != 0 || names(t, r.Made[0].To) != names(t, d) {
			t.Errorf("%s %+v %q", hide, r, names(t, to))
		}
	}
}

func TestCancelAndFullDiskLeaveNothing(t *testing.T) {
	need(t, "bwrap", "bsdtar")
	dir, to := t.TempDir(), t.TempDir()
	d := source(t, dir)
	put(t, filepath.Join(d, "big"), strings.Repeat("0123456789", 3<<20))
	made := (&Task{}).Create(context.Background(), []string{d}, dir, "x", ".tar.zst", "")
	for _, reserve := range []int64{0, 1 << 60} {
		ctx, cancel := context.WithCancel(context.Background())
		report := func(p ops.Progress) {
			if p.Files > 0 && reserve == 0 {
				cancel()
			}
		}
		r := (&Task{Report: report, Reserve: reserve}).Extract(ctx, made.Made[0].To, to, "")
		if reserve == 0 && !r.Cancelled || reserve != 0 && codes(r) != "x.tar.zst:space" {
			t.Errorf("%+v", r)
		}
		r = (&Task{Report: report, Reserve: reserve}).Create(ctx, []string{d}, to, "y", ".zip", "")
		if reserve == 0 && !r.Cancelled || reserve != 0 && codes(r) != "y.zip:space" {
			t.Errorf("%+v", r)
		}
		if got := names(t, to); got != "" {
			t.Errorf("left %q", got)
		}
		cancel()
	}
}

func TestStaleFolderIsSwept(t *testing.T) {
	need(t, "bwrap", "bsdtar")
	dir := t.TempDir()
	left, err := ops.NewPartDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	left.Close()
	old := left.Name()
	put(t, filepath.Join(old, "x"), "x")
	busy, err := ops.NewPartDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer busy.Close()
	past := time.Now().Add(-time.Hour)
	_ = os.Chtimes(old, past, past)
	_ = os.Chtimes(busy.Name(), past, past)
	ops.SweepDirs(filepath.Dir(busy.Name()))
	if _, err := os.Stat(busy.Name()); err != nil {
		t.Error("a folder in use was swept")
	}
	put(t, filepath.Join(dir, "a.txt"), "a")
	r := (&Task{}).Create(context.Background(), []string{filepath.Join(dir, "a.txt")}, dir, "a", ".7z", "")
	if len(r.Made) != 1 || names(t, dir) != "a.7z a.txt" {
		t.Errorf("%+v %q", r, names(t, dir))
	}
}

func TestPacksAndUnpacksWhenTheUmaskTakesTheOwnersWrite(t *testing.T) {
	need(t, "bwrap", "bsdtar")
	dir, out, back := t.TempDir(), t.TempDir(), t.TempDir()
	put(t, filepath.Join(dir, "d", "a"), "a")
	put(t, filepath.Join(dir, "d", "b"), "b")
	was := syscall.Umask(0o222)
	defer syscall.Umask(was)
	r := (&Task{}).Create(context.Background(), []string{filepath.Join(dir, "d", "a"), filepath.Join(dir, "d", "b")}, out, "two", ".tar", "")
	if len(r.Failed) > 0 || len(r.Made) != 1 {
		t.Fatalf("%+v", r)
	}
	r = (&Task{}).Extract(context.Background(), filepath.Join(out, "two.tar"), back, "")
	if len(r.Failed) > 0 || len(r.Made) != 1 {
		t.Fatalf("%+v", r)
	}
	for _, p := range []string{filepath.Join(out, "two.tar"), filepath.Join(back, "two")} {
		if _, err := unix.Lgetxattr(p, "user.sell.part", make([]byte, 256)); err != unix.ENODATA {
			t.Errorf("%s still carries the mark: %v", p, err)
		}
	}
	_ = os.Chmod(filepath.Join(back, "two"), 0o755)
}

func TestZipNamesFromWindows(t *testing.T) {
	need(t, "bwrap", "bsdtar")
	dir := t.TempDir()
	var b bytes.Buffer
	w := zip.NewWriter(&b)
	for _, n := range []string{"d\\inner.txt", "d\\two.txt"} {
		f, _ := w.CreateHeader(&zip.FileHeader{Name: n, NonUTF8: true})
		_, _ = f.Write([]byte("x"))
	}
	_ = w.Close()
	put(t, filepath.Join(dir, "w.zip"), b.String())
	r := (&Task{}).Extract(context.Background(), filepath.Join(dir, "w.zip"), dir, "")
	if len(r.Made) != 1 || names(t, r.Made[0].To) != "inner.txt two.txt" {
		t.Errorf("%+v %q", r, names(t, dir))
	}
}

func TestUnreadableFileIsReportedAndTheRestPacked(t *testing.T) {
	need(t, "bwrap", "bsdtar")
	if os.Geteuid() == 0 {
		t.Skip("root reads everything")
	}
	dir := t.TempDir()
	d := source(t, dir)
	if err := os.Chmod(filepath.Join(d, "a.txt"), 0); err != nil {
		t.Fatal(err)
	}
	r := (&Task{}).Create(context.Background(), []string{d}, dir, "x", ".zip", "")
	if len(r.Made) != 1 || codes(r) != "a.txt:denied" {
		t.Errorf("%+v", r)
	}
}

func TestNamesMadeOfDotsStayInside(t *testing.T) {
	need(t, "bwrap", "bsdtar", "gzip")
	home := t.TempDir()
	to := filepath.Join(home, "to")
	put(t, filepath.Join(to, "x"), "x")
	if err := exec.Command("gzip", filepath.Join(to, "x")).Run(); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(filepath.Join(to, "x.gz"), filepath.Join(to, "...gz")); err != nil {
		t.Fatal(err)
	}
	evil(t, filepath.Join(to, "...tar"), []tar.Header{{Name: "a", Typeflag: tar.TypeReg}, {Name: "b", Typeflag: tar.TypeReg}})
	for _, n := range []string{"...gz", "...tar"} {
		r := (&Task{}).Extract(context.Background(), filepath.Join(to, n), to, "")
		if len(r.Made) != 1 || filepath.Dir(r.Made[0].To) != to {
			t.Errorf("%s %+v", n, r)
		}
	}
	if got := names(t, home); strings.Contains(got, "part") || !strings.HasPrefix(got, "to to/") {
		t.Errorf("%q", got)
	}
}

func TestLinksToTheTopKeepTheirFolder(t *testing.T) {
	need(t, "bwrap", "bsdtar")
	for _, h := range []tar.Header{{Name: "folder/link", Typeflag: tar.TypeSymlink, Linkname: "../beside"}, {Name: "link", Typeflag: tar.TypeSymlink, Linkname: "."}} {
		dir := t.TempDir()
		put(t, filepath.Join(dir, "beside"), "mine")
		file := filepath.Join(dir, "w.tar")
		evil(t, file, []tar.Header{h})
		r := (&Task{}).Extract(context.Background(), file, dir, "")
		if len(r.Made) != 1 || r.Made[0].To != filepath.Join(dir, "w") {
			t.Errorf("%s: %+v", h.Name, r)
		}
	}
}

func TestSameNamesFromTwoFoldersAreBothPacked(t *testing.T) {
	need(t, "bwrap", "bsdtar")
	dir := t.TempDir()
	put(t, filepath.Join(dir, "a/r.txt"), "1")
	put(t, filepath.Join(dir, "b/r.txt"), "2")
	r := (&Task{}).Create(context.Background(), []string{filepath.Join(dir, "a/r.txt"), filepath.Join(dir, "b/r.txt")}, dir, "x", ".zip", "")
	x := (&Task{}).Extract(context.Background(), r.Made[0].To, dir, "")
	if len(x.Made) != 1 || names(t, x.Made[0].To) != "r (2).txt r.txt" {
		t.Errorf("%+v", x)
	}
}

func TestPlainTextNamedLikeACompressedFile(t *testing.T) {
	dir := t.TempDir()
	put(t, filepath.Join(dir, "x.gz"), "just text")
	if r := (&Task{}).Extract(context.Background(), filepath.Join(dir, "x.gz"), dir, ""); codes(r) != "x.gz:format" || names(t, dir) != "x.gz" {
		t.Errorf("%+v", r)
	}
}

func TestNamesLikeAHalfFileComeOutAndStay(t *testing.T) {
	need(t, "bwrap", "bsdtar", "gzip")
	dir, src := t.TempDir(), t.TempDir()
	file := filepath.Join(dir, "p.tar")
	evil(t, file, []tar.Header{{Name: ".sell-part-0123456789abcdef/x", Typeflag: tar.TypeReg}, {Name: "ok", Typeflag: tar.TypeReg}})
	if r := (&Task{}).Extract(context.Background(), file, dir, ""); len(r.Made) != 1 || len(r.Failed) != 0 {
		t.Fatalf("%+v", r)
	}
	single := filepath.Join(src, ".sell-part-00000000000000aa.gz")
	put(t, filepath.Join(src, ".sell-part-00000000000000aa"), "packed alone")
	if out, err := exec.Command("gzip", filepath.Join(src, ".sell-part-00000000000000aa")).CombinedOutput(); err != nil {
		t.Fatal(string(out))
	}
	if r := (&Task{}).Extract(context.Background(), single, dir, ""); len(r.Made) != 1 || len(r.Failed) != 0 {
		t.Fatalf("%+v", r)
	}
	old := time.Now().Add(-time.Hour)
	_ = os.Chtimes(filepath.Join(dir, "p", ".sell-part-0123456789abcdef"), old, old)
	if f, err := ops.NewPartDir(filepath.Join(dir, "p")); err == nil {
		f.Close()
		_ = os.Remove(f.Name())
	}
	put(t, filepath.Join(src, "other"), "o")
	r := (&ops.Job{}).Copy(context.Background(), []string{filepath.Join(src, "other")}, dir)
	if len(r.Failed) > 0 {
		t.Fatalf("%+v", r)
	}
	if got, _ := os.ReadFile(filepath.Join(dir, ".sell-part-00000000000000aa")); string(got) != "packed alone" {
		t.Error("a file named like a half file was swept after it came out")
	}
	if _, err := os.Stat(filepath.Join(dir, "p", ".sell-part-0123456789abcdef", "x")); err != nil {
		t.Error("a folder named like a half file was swept after it came out")
	}
	out := t.TempDir()
	if r := (&Task{}).Create(context.Background(), []string{dir}, out, "all", ".tar", ""); len(r.Failed) != 0 {
		t.Fatalf("%+v", r)
	}
	back := t.TempDir()
	if r := (&Task{}).Extract(context.Background(), filepath.Join(out, "all.tar"), back, ""); len(r.Failed) != 0 {
		t.Fatalf("%+v", r)
	}
	if _, err := os.Stat(filepath.Join(back, filepath.Base(dir), ".sell-part-00000000000000aa")); err != nil {
		t.Error("packing left out a file of the user's named like a half file")
	}
}

func TestDamagedLockedArchiveStillLosesItsUnsafeLinks(t *testing.T) {
	need(t, "bwrap", "bsdtar", "7z")
	dir, to := t.TempDir(), t.TempDir()
	d := filepath.Join(dir, "d")
	put(t, filepath.Join(d, "zz"), strings.Repeat("0123456789abcdef", 20000))
	if err := os.Symlink("/etc", filepath.Join(d, "a")); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(dir, "p.7z")
	c := exec.Command("7z", "a", "-snl", "-ms=off", "-mx=0", "-psecret", file, "d")
	c.Dir = dir
	if out, err := c.CombinedOutput(); err != nil {
		t.Fatal(string(out))
	}
	f, err := os.OpenFile(file, os.O_WRONLY, 0)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = f.WriteAt(bytes.Repeat([]byte{7}, 4096), 100000)
	f.Close()
	r := (&Task{}).Extract(context.Background(), file, to, "secret")
	if len(r.Failed) == 0 {
		t.Errorf("no failure told: %+v", r)
	}
	_ = filepath.WalkDir(to, func(p string, e fs.DirEntry, _ error) error {
		if e.Type()&fs.ModeSymlink != 0 {
			t.Errorf("kept the link %s", p)
		}
		return nil
	})
}

func TestASourceThatShrinksWhilePackingLeavesNoArchive(t *testing.T) {
	for _, ext := range []string{".tar", ".zip"} {
		t.Run(ext, func(t *testing.T) {
			d, dir := t.TempDir(), t.TempDir()
			big := filepath.Join(d, "big")
			put(t, filepath.Join(d, "ok"), "fine")
			put(t, big, strings.Repeat("x", 4<<20))
			cut := false
			r := (&Task{Report: func(p ops.Progress) {
				if !cut && p.Bytes > 100000 {
					cut = true
					_ = os.Truncate(big, 1000)
				}
			}}).Create(context.Background(), []string{filepath.Join(d, "ok"), big}, dir, "pack", ext, "")
			if !cut {
				t.Skip("no progress came during the copy")
			}
			if len(r.Made) != 0 || !strings.Contains(codes(r), "changed") {
				t.Fatalf("%+v %s", r, codes(r))
			}
			if got := names(t, dir); got != "" {
				t.Fatalf("left %q", got)
			}
		})
	}
}

func TestSpaceThatCannotBeReadStopsTheJob(t *testing.T) {
	f, err := os.CreateTemp(t.TempDir(), "x")
	if err != nil {
		t.Fatal(err)
	}
	if err := space(f, 0); err != nil {
		t.Fatal(err)
	}
	f.Close()
	if err := space(f, 0); err == nil {
		t.Fatal("a free space that could not be read let the job go on")
	}
}

func TestSevenZipChecksSpaceOftenWithRoomForAFastDisk(t *testing.T) {
	if sevenTick > 50*time.Millisecond {
		t.Fatal(sevenTick)
	}
	if fast := int64(7<<30) * int64(sevenTick) / int64(time.Second); sevenSpare < fast {
		t.Fatalf("a 7 GB/s disk writes %d bytes between two checks, more than the %d kept spare", fast, sevenSpare)
	}
}

func TestStartingOverWithSevenZipForgetsWhatTheFirstPassSaw(t *testing.T) {
	u := &unpack{Task: &Task{}, wide: true, dirs: []stamped{{name: "d"}}, links: []link{{name: "l", target: "/etc"}}}
	u.now.Files = 3
	u.res.Failed = []ops.Failure{{Path: "x", Code: "broken"}}
	u.restart()
	if u.wide || u.dirs != nil || u.links != nil || u.now.Files != 0 || u.res.Failed != nil {
		t.Fatalf("%+v", u)
	}
}

func TestSevenZipLooksForRoomBeforeItStarts(t *testing.T) {
	need(t, "bwrap", "bsdtar", "7z")
	dir, to := t.TempDir(), t.TempDir()
	d := source(t, dir)
	file := filepath.Join(dir, "p.7z")
	if out, err := exec.Command("7z", "a", "-snl", "-psecret", "-mhe=on", file, d).CombinedOutput(); err != nil {
		t.Fatal(string(out))
	}
	r := (&Task{Reserve: 1 << 62}).Extract(context.Background(), file, to, "secret")
	if len(r.Made) != 0 || !strings.Contains(codes(r), "space") {
		t.Fatalf("%+v %s", r, codes(r))
	}
	if got := names(t, to); got != "" {
		t.Fatalf("left %q", got)
	}
}

func TestTheSevenZipSpareShrinksOnASmallDisk(t *testing.T) {
	const mib = 1 << 20
	for _, c := range []struct{ free, reserve, want int64 }{
		{500 * mib, 128 * mib, 93 * mib},
		{900 * mib, 128 * mib, 193 * mib},
		{100 << 30, 128 * mib, sevenSpare},
		{100 * mib, 128 * mib, 0},
	} {
		if got := sevenSpareFor(c.free, c.reserve); got != c.want {
			t.Errorf("free %d: %d, want %d", c.free/mib, got/mib, c.want/mib)
		}
	}
}
