package disks

import (
	"context"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/godbus/dbus/v5"
	"golang.org/x/sys/unix"
)

type Progress func(done, total uint64)

func paced(p Progress) Progress {
	var last time.Time
	return func(done, total uint64) {
		if p != nil && (done == total || time.Since(last) > 200*time.Millisecond) {
			last = time.Now()
			p(done, total)
		}
	}
}

func room(dir string) uint64 {
	var st unix.Statfs_t
	if unix.Statfs(dir, &st) != nil {
		return 0
	}
	return st.Bavail * uint64(st.Bsize)
}

func copyDevice(ctx context.Context, dst io.Writer, src io.ReaderAt, size uint64, tell Progress) (uint64, error) {
	const step, small = 1 << 20, 4096
	buf, bad := make([]byte, step), uint64(0)
	for at := uint64(0); at < size; {
		if err := ctx.Err(); err != nil {
			return bad, err
		}
		want := min(uint64(step), size-at)
		if n, err := src.ReadAt(buf[:want], int64(at)); uint64(n) < want {
			if err != nil && !errors.Is(err, syscall.EIO) {
				return bad, err
			}
			for o := uint64(0); o < want; o += small {
				piece := buf[o:min(o+small, want)]
				if n, _ := src.ReadAt(piece, int64(at+o)); n < len(piece) {
					clear(piece)
					bad += uint64(len(piece))
				}
			}
		}
		if _, err := dst.Write(buf[:want]); err != nil {
			return bad, err
		}
		at += want
		tell(at, size)
	}
	return bad, nil
}

func (c *Client) BackupImage(ctx context.Context, objPath, out string, replace bool, tell Progress) (uint64, error) {
	if !filepath.IsAbs(out) {
		return 0, ErrInvalid
	}
	if _, err := os.Lstat(out); err == nil && !replace {
		return 0, ErrExists
	}
	snap, err := c.Snapshot()
	if err != nil {
		return 0, err
	}
	b, ok := snap.Blocks[objPath]
	if !ok {
		return 0, ErrNotFound
	}
	if err := CheckOnlyEnv(c.onlyEnv, backing(snap, b).Device); err != nil {
		return 0, err
	}
	if room(filepath.Dir(out)) < b.Size {
		return 0, ErrNoSpace
	}
	src, err := c.open(objPath, "OpenForBackup", emptyOpts())
	if err != nil {
		return 0, err
	}
	defer src.Close()
	dst, err := os.CreateTemp(filepath.Dir(out), ".sell-image-*")
	if err != nil {
		return 0, err
	}
	defer os.Remove(dst.Name())
	defer dst.Close()
	bad, err := copyDevice(ctx, dst, src, b.Size, paced(tell))
	if err == nil {
		err = dst.Sync()
	}
	if err != nil {
		return bad, err
	}
	return bad, settle(dst.Name(), out, replace)
}

var unpackers = map[string][]string{".xz": {"xz", "-dc", "--"}, ".gz": {"gzip", "-dc", "--"}, ".zst": {"zstd", "-dc", "--"}, ".bz2": {"bzip2", "-dc", "--"}}

func unpackedSize(ctx context.Context, name string, limit uint64) (uint64, error) {
	argv := unpackers[filepath.Ext(name)]
	if argv == nil {
		return 0, nil
	}
	if filepath.Ext(name) == ".xz" {
		raw, err := exec.CommandContext(ctx, "xz", "--robot", "--list", "--", name).Output()
		if err != nil {
			return 0, err
		}
		for _, line := range strings.Split(string(raw), "\n") {
			if f := strings.Split(line, "\t"); f[0] == "totals" && len(f) > 4 {
				return strconv.ParseUint(f[4], 10, 64)
			}
		}
		return 0, ErrInvalid
	}
	ctx, stop := context.WithCancel(ctx)
	defer stop()
	child := exec.CommandContext(ctx, argv[0], append(argv[1:len(argv):len(argv)], name)...)
	out, err := child.StdoutPipe()
	if err != nil {
		return 0, err
	}
	if err := child.Start(); err != nil {
		return 0, err
	}
	n, err := io.Copy(io.Discard, io.LimitReader(out, int64(limit)+1))
	if uint64(n) > limit {
		stop()
		_ = child.Wait()
		return uint64(n), nil
	}
	return uint64(n), errors.Join(err, child.Wait())
}

func copyImage(ctx context.Context, dst io.Writer, src io.Reader, limit, total uint64, tell Progress) error {
	buf, done := make([]byte, 1<<20), uint64(0)
	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		n, err := io.ReadFull(src, buf)
		if done+uint64(n) > limit {
			return ErrTooBig
		}
		if n > 0 {
			if _, werr := dst.Write(buf[:n]); werr != nil {
				return werr
			}
			done += uint64(n)
			tell(done, max(total, done))
		}
		if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
			return nil
		}
		if err != nil {
			return err
		}
	}
}

func (c *Client) RestoreImage(ctx context.Context, objPath, in string, g Guard, tell Progress) error {
	if !filepath.IsAbs(in) {
		return ErrInvalid
	}
	file, err := os.Open(in)
	if err != nil {
		return err
	}
	defer file.Close()
	st, err := file.Stat()
	if err != nil {
		return err
	}
	if !st.Mode().IsRegular() || st.Size() == 0 {
		return ErrInvalid
	}
	_, b, err := c.guardedBlock(objPath, g)
	if err != nil {
		return err
	}
	var src io.Reader = file
	total, unpack := uint64(st.Size()), unpackers[filepath.Ext(in)]
	if unpack != nil {
		if total, err = unpackedSize(ctx, in, b.Size); err != nil {
			return err
		}
	}
	if total > b.Size {
		return ErrTooBig
	}
	if _, b, err = c.take(objPath, g); err != nil {
		return err
	}
	dst, err := c.openToWrite(objPath, "OpenForRestore", emptyOpts(), g)
	if err != nil {
		return err
	}
	var child *exec.Cmd
	if unpack != nil {
		child = exec.CommandContext(ctx, unpack[0], append(unpack[1:len(unpack):len(unpack)], in)...)
		if src, err = child.StdoutPipe(); err == nil {
			err = child.Start()
		}
		if err != nil {
			dst.Close()
			return err
		}
	}
	err = copyImage(ctx, dst, src, b.Size, total, paced(tell))
	if child != nil {
		if err != nil {
			_ = child.Process.Kill()
		}
		if werr := child.Wait(); err == nil {
			err = werr
		}
	}
	if err == nil {
		err = dst.Sync()
	}
	err = errors.Join(err, dst.Close())
	_ = c.at(objPath).Call("org.freedesktop.UDisks2.Block.Rescan", 0, emptyOpts()).Err
	return err
}

func (c *Client) open(objPath, method string, opts map[string]dbus.Variant) (*os.File, error) {
	var fd dbus.UnixFD
	if err := c.at(objPath).Call("org.freedesktop.UDisks2.Block."+method, 0, opts).Store(&fd); err != nil {
		return nil, err
	}
	return os.NewFile(uintptr(fd), objPath), nil
}

func (c *Client) openToWrite(objPath, method string, opts map[string]dbus.Variant, g Guard) (*os.File, error) {
	_, b, err := c.guardedBlock(objPath, g)
	if err != nil {
		return nil, err
	}
	was := plugged(inSys(b.Device))
	f, err := c.open(objPath, method, opts)
	if err != nil {
		return nil, err
	}
	_, b, err = c.guardedBlock(objPath, g)
	if err == nil {
		err = sameDevice(f, b)
	}
	if err == nil && plugged(inSys(b.Device)) != was {
		err = ErrMismatch
	}
	if err != nil {
		return nil, errors.Join(err, f.Close())
	}
	return f, nil
}

func inSys(device string) string {
	at, err := filepath.EvalSymlinks(filepath.Join("/sys/class/block", filepath.Base(device)))
	if err != nil {
		return ""
	}
	return at
}

func plugged(at string) string {
	for _, dir := range []string{at, filepath.Dir(at)} {
		if seq, err := os.ReadFile(filepath.Join(dir, "diskseq")); err == nil {
			return strings.TrimSpace(string(seq))
		}
	}
	return ""
}

func sameDevice(f *os.File, b *Block) error {
	opened, err := f.Stat()
	if err != nil {
		return err
	}
	named, err := os.Stat(b.Device)
	if err != nil {
		return err
	}
	size, err := f.Seek(0, io.SeekEnd)
	if err == nil {
		_, err = f.Seek(0, io.SeekStart)
	}
	if err != nil {
		return err
	}
	if !sameNode(opened, named) || uint64(size) != b.Size {
		return ErrMismatch
	}
	return nil
}

func sameNode(a, b os.FileInfo) bool {
	x, ok := a.Sys().(*syscall.Stat_t)
	y, too := b.Sys().(*syscall.Stat_t)
	if ok && too && a.Mode()&os.ModeDevice != 0 && b.Mode()&os.ModeDevice != 0 {
		return x.Rdev == y.Rdev && a.Mode().Type() == b.Mode().Type()
	}
	return os.SameFile(a, b)
}

func (c *Client) NewImage(name string, size uint64) (string, error) {
	if !filepath.IsAbs(name) || size < 1<<20 || size > 1<<50 {
		return "", ErrInvalid
	}
	f, err := os.OpenFile(name, os.O_CREATE|os.O_EXCL|os.O_RDWR, 0o600)
	if err != nil {
		return "", err
	}
	err = errors.Join(f.Truncate(int64(size)), f.Close())
	var p string
	if err == nil {
		p, err = c.LoopAttach(name, false)
	}
	if err != nil {
		_ = os.Remove(name)
	}
	return p, err
}

func (c *Client) Benchmark(ctx context.Context, objPath string, writeMode bool, samples, sampleBytes int, g Guard, tell Progress) (*BenchResult, error) {
	snap, err := c.Snapshot()
	if err != nil {
		return nil, err
	}
	b, ok := snap.Blocks[objPath]
	if !ok {
		return nil, ErrNotFound
	}
	if err := CheckOnlyEnv(c.onlyEnv, backing(snap, b).Device); err != nil {
		return nil, err
	}
	opts := emptyOpts()
	if writeMode {
		if _, b, err = c.take(objPath, g); err != nil {
			return nil, err
		}
		opts["writable"] = dbus.MakeVariant(true)
	}
	open := func() (*os.File, error) { return c.open(objPath, "OpenForBenchmark", opts) }
	if writeMode {
		open = func() (*os.File, error) { return c.openToWrite(objPath, "OpenForBenchmark", opts, g) }
	}
	f, err := open()
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return RunBenchmarkFD(ctx, f, b.Size, writeMode, samples, sampleBytes, paced(tell))
}
