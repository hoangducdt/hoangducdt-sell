package archive

import (
	"archive/tar"
	"context"
	"errors"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
	"time"

	"golang.org/x/sys/unix"

	"sell-files/internal/ops"
	"sell-files/internal/paths"
)

const Reserve = 128 << 20

type Task struct {
	Report  func(ops.Progress)
	Reserve int64

	now ops.Progress
	res ops.Result
}

type link struct {
	name, target string
	at           time.Time
}

type stamped struct {
	name string
	at   time.Time
}

type unpack struct {
	*Task
	ctx     context.Context
	root    *os.Root
	dir     string
	from    string
	links   []link
	dirs    []stamped
	unspent int64
}

var singles = map[string]bool{".gz": true, ".xz": true, ".zst": true, ".bz2": true, ".lz4": true, ".lzma": true, ".lz": true}

func Single(name string) (string, bool) {
	base, ext := paths.SplitExt(name)
	return base, singles[strings.ToLower(ext)]
}

func (t *Task) report() {
	if t.Report != nil {
		t.Report(t.now)
	}
}

func (t *Task) fail(p string, err error) {
	if Code(err) == "cancelled" {
		t.res.Cancelled = true
		return
	}
	t.res.Failed = append(t.res.Failed, ops.Failure{Path: p, Code: Code(err)})
}

func (t *Task) Extract(ctx context.Context, src, dir, password string) ops.Result {
	if t.Reserve == 0 {
		t.Reserve = Reserve
	}
	if err := t.extract(ctx, src, dir, password); err != nil {
		if ctx.Err() != nil {
			err = ctx.Err()
		}
		t.fail(src, err)
	}
	return t.res
}

func (t *Task) extract(ctx context.Context, src, dir, password string) error {
	if !typeable(password) {
		return ErrPassword
	}
	in, err := os.OpenFile(src, os.O_RDONLY|unix.O_NONBLOCK, 0)
	if err != nil {
		return err
	}
	defer in.Close()
	fi, err := in.Stat()
	if err != nil {
		return err
	}
	if !fi.Mode().IsRegular() {
		return ErrFormat
	}
	if fi.Size() == 0 {
		return ErrEmpty
	}
	t.now.AllBytes = fi.Size()
	t.now.Name = filepath.Base(src)
	t.report()
	if base, ok := Single(filepath.Base(src)); ok {
		return t.single(ctx, in, src, filepath.Join(dir, base))
	}
	lock, err := ops.NewPartDir(dir)
	if err != nil {
		return err
	}
	defer lock.Close()
	defer os.RemoveAll(lock.Name())
	broken := t.stream(ctx, in, src, lock.Name(), password)
	if broken == ErrLocked {
		t.now.Files, t.res.Failed = 0, nil
		broken = t.sevenZip(ctx, in, src, lock.Name(), password)
	}
	if broken != nil && broken != ErrBroken {
		return broken
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	list, err := os.ReadDir(lock.Name())
	if err != nil {
		return err
	}
	if len(list) == 0 {
		if broken != nil {
			return broken
		}
		if len(t.res.Failed) == 0 {
			return ErrEmpty
		}
		return nil
	}
	base, _ := paths.SplitExt(filepath.Base(src))
	from, want := lock.Name(), filepath.Join(dir, base)
	if len(list) == 1 {
		from, want = filepath.Join(lock.Name(), list[0].Name()), filepath.Join(dir, list[0].Name())
	} else if err := os.Chmod(from, 0o777&^umask()); err != nil {
		return err
	}
	to, err := ops.Place(from, want)
	if err != nil {
		return err
	}
	t.res.Made = append(t.res.Made, ops.Pair{From: src, To: to})
	return broken
}

func umask() fs.FileMode {
	raw, err := os.ReadFile("/proc/self/status")
	if err == nil {
		for l := range strings.SplitSeq(string(raw), "\n") {
			if v, ok := strings.CutPrefix(l, "Umask:\t"); ok {
				n := fs.FileMode(0)
				for _, c := range v {
					n = n<<3 | fs.FileMode(c-'0')
				}
				return n & 0o777
			}
		}
	}
	return 0o077
}

func (t *Task) single(ctx context.Context, in *os.File, src, to string) error {
	run, stop := context.WithCancel(ctx)
	defer stop()
	c, err := boxed(run, nil, "bsdcat")
	if err != nil {
		return err
	}
	said := &notes{stop: stop}
	c.Stdin, c.Stderr = in, said
	out, err := c.StdoutPipe()
	if err != nil {
		return err
	}
	part, err := ops.NewPart(filepath.Dir(to))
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
	if err := c.Start(); err != nil {
		return ErrTool
	}
	u := &unpack{Task: t, ctx: ctx, dir: filepath.Dir(to)}
	_, copyErr := io.Copy(u.meter(part, in), out)
	if copyErr != nil {
		stop()
	}
	waitErr := c.Wait()
	if copyErr != nil {
		return copyErr
	}
	if err := said.verdict(waitErr != nil); err != nil {
		return err
	}
	if err := part.Chmod(0o666 &^ umask()); err != nil {
		return err
	}
	if fi, err := in.Stat(); err == nil {
		_ = os.Chtimes(part.Name(), time.Time{}, fi.ModTime())
	}
	at, err := ops.Place(part.Name(), to)
	if err != nil {
		return err
	}
	placed = true
	t.now.Files++
	t.res.Made = append(t.res.Made, ops.Pair{From: src, To: at})
	return nil
}

func (t *Task) stream(ctx context.Context, in *os.File, src, dir, password string) error {
	run, stop := context.WithCancel(ctx)
	defer stop()
	said := &notes{stop: stop}
	from := "@-"
	if password != "" {
		from, said.most = "@/dev/fd/3", 1
	}
	c, err := boxed(run, nil, "bsdtar", "-c", "--format", "pax", "-f", "-", from)
	if err != nil {
		return err
	}
	c.Stderr = said
	if password != "" {
		c.Stdin, c.ExtraFiles = secret(password), []*os.File{in}
	} else {
		c.Stdin = in
	}
	out, err := c.StdoutPipe()
	if err != nil {
		return err
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return err
	}
	defer root.Close()
	if err := c.Start(); err != nil {
		return ErrTool
	}
	u := &unpack{Task: t, ctx: ctx, root: root, dir: dir, from: src}
	readErr := u.read(tar.NewReader(out), in)
	if readErr != nil {
		stop()
	} else {
		_, _ = io.Copy(io.Discard, out)
	}
	waitErr := c.Wait()
	if verdict := said.verdict(waitErr != nil && readErr == nil); verdict != nil && verdict != ErrBroken {
		return verdict
	} else if readErr == nil && verdict != nil {
		readErr = verdict
	}
	if readErr != nil && readErr != ErrBroken {
		return readErr
	}
	u.finish()
	return readErr
}

func (u *unpack) read(tr *tar.Reader, in *os.File) error {
	for {
		h, err := tr.Next()
		if err := u.ctx.Err(); err != nil {
			return err
		}
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return ErrBroken
		}
		err = u.entry(h, tr, in)
		if err == nil {
			continue
		}
		if ops.Stops(err) || err == ErrBroken {
			return err
		}
		u.fail(filepath.Join(u.from, h.Name), err)
	}
}

func clean(name string) (string, error) {
	for part := range strings.SplitSeq(name, "/") {
		if part == ".." {
			return "", ErrOutside
		}
	}
	return path.Clean(strings.TrimLeft(name, "/")), nil
}

func (u *unpack) entry(h *tar.Header, r io.Reader, in *os.File) error {
	name, err := clean(h.Name)
	if err != nil {
		return err
	}
	if name == "." {
		return nil
	}
	if name == "" || strings.HasPrefix(name, "/") {
		return ErrOutside
	}
	perm := h.FileInfo().Mode().Perm()
	if h.Typeflag == tar.TypeDir {
		u.dirs = append(u.dirs, stamped{name, h.ModTime})
		return u.root.MkdirAll(name, perm|0o700)
	}
	if up := path.Dir(name); up != "." {
		if err := u.root.MkdirAll(up, 0o777); err != nil {
			return err
		}
	}
	u.now.Name = path.Base(name)
	switch h.Typeflag {
	case tar.TypeReg:
		if err := u.file(name, perm, h, r, in); err != nil {
			return err
		}
	case tar.TypeSymlink:
		if !Inner(name, h.Linkname) {
			return ErrOutside
		}
		u.links = append(u.links, link{name, h.Linkname, h.ModTime})
	case tar.TypeLink:
		old, err := clean(h.Linkname)
		if err != nil {
			return err
		}
		if err := u.root.Link(old, name); err != nil {
			return err
		}
	default:
		return ops.ErrSpecial
	}
	u.now.Files++
	u.report()
	return nil
}

func Inner(name, target string) bool {
	if target == "" || strings.HasPrefix(target, "/") {
		return false
	}
	up, down := 0, false
	for part := range strings.SplitSeq(target, "/") {
		switch part {
		case "", ".":
		case "..":
			if down {
				return false
			}
			up++
		default:
			down = true
		}
	}
	return up <= strings.Count(name, "/")
}

func (u *unpack) file(name string, perm fs.FileMode, h *tar.Header, r io.Reader, in *os.File) error {
	if perm == 0 {
		perm = 0o666
	}
	open := func() (*os.File, error) {
		return u.root.OpenFile(name, os.O_WRONLY|os.O_CREATE|os.O_EXCL, perm|0o600)
	}
	out, err := open()
	if errors.Is(err, fs.ErrExist) {
		if fi, e := u.root.Lstat(name); e != nil || !fi.Mode().IsRegular() {
			return err
		}
		if err := u.root.Remove(name); err != nil {
			return err
		}
		out, err = open()
	}
	if err != nil {
		return err
	}
	_, err = io.Copy(u.meter(out, in), r)
	if e := out.Close(); err == nil {
		err = e
	}
	if err != nil {
		_ = u.root.Remove(name)
		if errors.Is(err, io.ErrUnexpectedEOF) {
			return ErrBroken
		}
		return err
	}
	_ = u.root.Chtimes(name, time.Time{}, h.ModTime)
	return nil
}

func (u *unpack) finish() {
	for _, l := range u.links {
		if err := u.root.Symlink(l.target, l.name); err != nil {
			u.fail(filepath.Join(u.from, l.name), err)
			continue
		}
		ts := unix.NsecToTimespec(l.at.UnixNano())
		_ = unix.UtimesNanoAt(unix.AT_FDCWD, filepath.Join(u.dir, l.name), []unix.Timespec{ts, ts}, unix.AT_SYMLINK_NOFOLLOW)
	}
	for i := len(u.dirs) - 1; i >= 0; i-- {
		_ = u.root.Chtimes(u.dirs[i].name, time.Time{}, u.dirs[i].at)
	}
}

type metered struct {
	u   *unpack
	out io.Writer
	in  *os.File
}

func (u *unpack) meter(out io.Writer, in *os.File) io.Writer { return &metered{u, out, in} }

func (m *metered) Write(p []byte) (int, error) {
	if err := m.u.ctx.Err(); err != nil {
		return 0, err
	}
	m.u.unspent -= int64(len(p))
	if m.u.unspent <= 0 {
		m.u.unspent = 16 << 20
		if err := space(m.u.dir, m.u.Reserve); err != nil {
			return 0, err
		}
	}
	n, err := m.out.Write(p)
	if at, e := m.in.Seek(0, io.SeekCurrent); e == nil {
		m.u.now.Bytes = min(at, m.u.now.AllBytes)
	}
	m.u.report()
	return n, err
}
