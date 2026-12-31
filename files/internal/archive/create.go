package archive

import (
	"archive/tar"
	"context"
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"golang.org/x/sys/unix"

	"sell-files/internal/ops"
	"sell-files/internal/paths"
)

type format struct {
	argv  []string
	lock  bool
	room  bool
	many  string
	level string
	least int
}

var formats = map[string]format{
	".zip":     {argv: []string{"--format", "zip"}, lock: true, level: "zip:compression-level="},
	".7z":      {argv: []string{"--format", "7zip"}, room: true},
	".tar.gz":  {argv: []string{"--format", "pax", "--gzip"}, level: "gzip:compression-level="},
	".tar.xz":  {argv: []string{"--format", "pax", "--xz"}, many: "xz:threads=0", level: "xz:compression-level="},
	".tar.zst": {argv: []string{"--format", "pax", "--zstd"}, many: "zstd:threads=0", level: "zstd:compression-level=", least: 1},
	".tar.bz2": {argv: []string{"--format", "pax", "--bzip2"}},
	".tar":     {argv: []string{"--format", "pax"}},
}

func (t *Task) Create(ctx context.Context, src []string, dir, name, ext, password string) ops.Result {
	if t.Reserve == 0 {
		t.Reserve = Reserve
	}
	if err := t.create(ctx, src, dir, name, ext, password); err != nil {
		if ctx.Err() != nil {
			err = ctx.Err()
		}
		t.fail(filepath.Join(dir, name+ext), err)
	}
	return t.res
}

func (t *Task) create(ctx context.Context, src []string, dir, name, ext, password string) error {
	kind, ok := formats[ext]
	if !ok || password != "" && !kind.lock {
		return ErrFormat
	}
	if !typeable(password) {
		return ErrPassword
	}
	if !paths.ValidName(name + ext) {
		return unix.EINVAL
	}
	for _, s := range src {
		t.measure(ctx, s)
	}
	run, stop := context.WithCancel(ctx)
	defer stop()
	argv := append([]string{"bsdtar", "-c", "-f", "/dev/fd/1"}, kind.argv...)
	var tuned []string
	if kind.many != "" {
		tuned = append(tuned, kind.many)
	}
	if password != "" {
		tuned = append(tuned, "zip:encryption=aes256")
	}
	if t.levelled && kind.level != "" {
		level := max(t.level, kind.least)
		if ext == ".tar.zst" && level == 9 {
			level = 19
		}
		tuned = append(tuned, kind.level+strconv.Itoa(level))
	}
	if len(tuned) > 0 {
		argv = append(argv, "--options", strings.Join(tuned, ","))
	}
	argv = append(argv, "@/dev/fd/3")
	var binds []string
	var held []*os.File
	if kind.room {
		room, err := ops.NewPartDir(dir)
		if err != nil {
			return err
		}
		defer room.Close()
		defer os.RemoveAll(room.Name())
		binds, held = []string{"--bind-fd", "4", "/tmp"}, append(held, room)
	}
	c, err := boxed(run, binds, argv...)
	if err != nil {
		return err
	}
	part, err := ops.NewPart(dir)
	if err != nil {
		return err
	}
	defer part.Close()
	placed := false
	defer func() {
		if !placed {
			_ = os.Remove(part.Name())
		}
	}()
	r, w, err := os.Pipe()
	if err != nil {
		return err
	}
	defer w.Close()
	said := &notes{stop: stop, most: 1}
	c.Stdin, c.Stdout, c.Stderr, c.ExtraFiles = secret(password), part, said, append([]*os.File{r}, held...)
	err = c.Start()
	r.Close()
	if err != nil {
		return ErrTool
	}
	packErr := t.pack(ctx, tar.NewWriter(w), src, part)
	w.Close()
	if packErr != nil {
		stop()
	}
	waitErr := c.Wait()
	if err := ctx.Err(); err != nil {
		return err
	}
	if waitErr != nil {
		if err := said.verdict(true); err != ErrBroken {
			return err
		}
	}
	if packErr != nil {
		return packErr
	}
	if waitErr != nil {
		return errors.New("bsdtar failed")
	}
	if t.now.Files == 0 && len(t.res.Failed) > 0 {
		return nil
	}
	if err := ops.Unmark(part); err != nil {
		return err
	}
	if err := part.Chmod(0o666 &^ umask()); err != nil {
		return err
	}
	if err := ops.Settle(part); err != nil {
		return err
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	to, err := ops.Place(part.Name(), filepath.Join(dir, name+ext))
	if err != nil {
		return err
	}
	placed = true
	from := dir
	if len(src) > 0 {
		from = src[0]
	}
	t.res.Made = append(t.res.Made, ops.Pair{From: from, To: to})
	return nil
}

func (t *Task) measure(ctx context.Context, p string) {
	_ = filepath.WalkDir(p, func(_ string, d fs.DirEntry, err error) error {
		if ctx.Err() != nil {
			return filepath.SkipAll
		}
		if err != nil || d.IsDir() {
			return nil
		}
		t.now.AllFiles++
		if fi, err := d.Info(); err == nil && fi.Mode().IsRegular() {
			t.now.AllBytes += fi.Size()
		}
		return nil
	})
}

func (t *Task) pack(ctx context.Context, w *tar.Writer, src []string, part *os.File) error {
	unspent := int64(0)
	used := map[string]bool{}
	if t.lead != nil {
		if err := t.lead(w); err != nil {
			return err
		}
	}
	for _, s := range src {
		top := filepath.Join(t.into, fresh(used, filepath.Base(s)))
		open, done := opener(s)
		err := filepath.WalkDir(s, func(p string, d fs.DirEntry, err error) error {
			if e := ctx.Err(); e != nil {
				return e
			}
			if err != nil {
				t.fail(p, err)
				return nil
			}
			if ops.Half(filepath.Dir(p), d.Name()) {
				if d.IsDir() {
					return filepath.SkipDir
				}
				return nil
			}
			rel, err := filepath.Rel(s, p)
			if err != nil {
				return err
			}
			err = t.add(ctx, w, p, filepath.Join(top, rel), d, func() (*os.File, error) { return open(rel) }, func(n int64) error {
				if unspent -= n; unspent > 0 {
					return nil
				}
				unspent = 16 << 20
				return space(part, t.Reserve)
			})
			var bad *skipped
			if as(err, &bad) {
				t.fail(p, bad.error)
				return nil
			}
			return err
		})
		done()
		if err != nil {
			return err
		}
	}
	return w.Close()
}

func fresh(used map[string]bool, name string) string {
	stem, ext := paths.SplitExt(name)
	for i := 2; used[name]; i++ {
		name = stem + " (" + strconv.Itoa(i) + ")" + ext
	}
	used[name] = true
	return name
}

const reading = os.O_RDONLY | unix.O_NOFOLLOW | unix.O_NONBLOCK

func opener(src string) (func(string) (*os.File, error), func()) {
	if fi, err := os.Lstat(src); err == nil && fi.IsDir() {
		if root, err := os.OpenRoot(src); err == nil {
			return func(rel string) (*os.File, error) { return root.OpenFile(rel, reading, 0) }, func() { _ = root.Close() }
		}
	}
	return func(string) (*os.File, error) { return os.OpenFile(src, reading, 0) }, func() {}
}

type skipped struct{ error }

func as(err error, to **skipped) bool {
	s, ok := err.(*skipped)
	*to = s
	return ok
}

func (t *Task) add(ctx context.Context, w *tar.Writer, p, name string, d fs.DirEntry, open func() (*os.File, error), spend func(int64) error) error {
	fi, err := d.Info()
	if err != nil {
		return &skipped{err}
	}
	h := &tar.Header{Name: name, Mode: int64(fi.Mode().Perm()), ModTime: fi.ModTime(), Format: tar.FormatPAX}
	var in *os.File
	switch {
	case fi.IsDir():
		h.Typeflag, h.Name = tar.TypeDir, name+"/"
	case fi.Mode()&fs.ModeSymlink != 0:
		h.Typeflag = tar.TypeSymlink
		if h.Linkname, err = os.Readlink(p); err != nil {
			return &skipped{err}
		}
	case fi.Mode().IsRegular():
		if in, err = open(); err != nil {
			return &skipped{err}
		}
		defer in.Close()
		if fi, err = in.Stat(); err != nil || !fi.Mode().IsRegular() {
			return &skipped{ops.ErrSpecial}
		}
		h.Typeflag, h.Size = tar.TypeReg, fi.Size()
	default:
		return &skipped{ops.ErrSpecial}
	}
	if err := w.WriteHeader(h); err != nil {
		return err
	}
	if in != nil {
		t.now.Name = filepath.Base(p)
		if err := t.send(ctx, w, in, h.Size, spend); err != nil {
			return err
		}
	}
	if !fi.IsDir() {
		t.now.Files++
	}
	t.report()
	return nil
}

func (t *Task) send(ctx context.Context, w io.Writer, in *os.File, size int64, spend func(int64) error) error {
	buf := make([]byte, 256<<10)
	short := false
	for size > 0 {
		if err := ctx.Err(); err != nil {
			return err
		}
		n := int(min(int64(len(buf)), size))
		if short {
			clear(buf)
		} else if got, err := io.ReadFull(in, buf[:n]); err != nil {
			if err != io.EOF && err != io.ErrUnexpectedEOF {
				return err
			}
			short = true
			clear(buf[got:])
		}
		if err := spend(int64(n)); err != nil {
			return err
		}
		if _, err := w.Write(buf[:n]); err != nil {
			return err
		}
		size -= int64(n)
		t.now.Bytes += int64(n)
		t.report()
	}
	if short {
		return Error("changed")
	}
	return nil
}
