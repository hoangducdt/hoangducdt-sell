package ops

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"golang.org/x/sys/unix"
)

const chunk = 4 << 20

func copyData(ctx context.Context, out, in *os.File, size int64, moved func(int64)) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if size == 0 {
		return stream(ctx, out, in, moved)
	}
	if unix.IoctlFileClone(int(out.Fd()), int(in.Fd())) == nil {
		moved(size)
		return nil
	}
	var at int64
	for at < size {
		from, to := at, size
		if d, err := in.Seek(at, unix.SEEK_DATA); err == nil {
			from = min(d, size)
			if h, err := in.Seek(d, unix.SEEK_HOLE); err == nil {
				to = min(h, size)
			}
		} else if errors.Is(err, unix.ENXIO) {
			from = size
		}
		moved(from - at)
		short, err := segment(ctx, out, in, from, to, moved)
		if err != nil {
			return err
		}
		if short >= 0 {
			return out.Truncate(short)
		}
		at = max(from, to)
	}
	return out.Truncate(size)
}

func segment(ctx context.Context, out, in *os.File, from, to int64, moved func(int64)) (int64, error) {
	fast := true
	var buf []byte
	for from < to {
		if err := ctx.Err(); err != nil {
			return -1, err
		}
		n := int(min(chunk, to-from))
		if fast {
			r, w := from, from
			got, err := unix.CopyFileRange(int(in.Fd()), &r, int(out.Fd()), &w, n, 0)
			if err == unix.EINTR {
				continue
			}
			if err == nil && got > 0 {
				from += int64(got)
				moved(int64(got))
				continue
			}
			if err == unix.ENOSPC || err == unix.EDQUOT || err == unix.EIO {
				return -1, err
			}
			fast = false
			buf = make([]byte, 1<<20)
		}
		got, err := in.ReadAt(buf[:min(n, len(buf))], from)
		if got > 0 {
			if _, err := out.WriteAt(buf[:got], from); err != nil {
				return -1, err
			}
			from += int64(got)
			moved(int64(got))
		}
		if err == io.EOF && from < to {
			return from, nil
		}
		if err != nil && err != io.EOF {
			return -1, err
		}
	}
	return -1, nil
}

func stream(ctx context.Context, out, in *os.File, moved func(int64)) error {
	buf := make([]byte, 256<<10)
	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		n, err := in.Read(buf)
		if n > 0 {
			if _, err := out.Write(buf[:n]); err != nil {
				return err
			}
			moved(int64(n))
		}
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
	}
}

func copyAttrs(out, in *os.File) {
	n, err := unix.Flistxattr(int(in.Fd()), nil)
	if err != nil || n <= 0 {
		return
	}
	list := make([]byte, n)
	if n, err = unix.Flistxattr(int(in.Fd()), list); err != nil {
		return
	}
	for name := range strings.SplitSeq(string(list[:n]), "\x00") {
		if !strings.HasPrefix(name, "user.") || strings.HasPrefix(name, "user.sell.") {
			continue
		}
		n, err := unix.Fgetxattr(int(in.Fd()), name, nil)
		if err != nil {
			continue
		}
		val := make([]byte, n)
		if n, err = unix.Fgetxattr(int(in.Fd()), name, val); err == nil {
			_ = unix.Fsetxattr(int(out.Fd()), name, val[:n], 0)
		}
	}
}

func settle(f *os.File) error {
	err := f.Sync()
	if errors.Is(err, unix.EINVAL) || errors.Is(err, unix.ENOTSUP) || errors.Is(err, unix.ENOSYS) {
		return nil
	}
	return err
}

func settleDir(dir string) error {
	d, err := os.Open(dir)
	if err != nil {
		return err
	}
	defer d.Close()
	return settle(d)
}

const (
	ntfs3Magic = 0x7366746e
	ntfsMagic  = 0x5346544e
)

func looseOrder(dir string) bool {
	var fs unix.Statfs_t
	if unix.Statfs(dir, &fs) == nil {
		switch uint32(fs.Type) {
		case unix.MSDOS_SUPER_MAGIC, unix.EXFAT_SUPER_MAGIC, ntfs3Magic, ntfsMagic:
			return true
		}
	}
	return overUSB(blockOf(dir), 4)
}

func blockOf(dir string) string {
	var st unix.Stat_t
	if unix.Stat(dir, &st) != nil {
		return ""
	}
	dev := st.Dev
	if unix.Major(dev) == 0 {
		at, err := filepath.EvalSymlinks(dir)
		if err != nil {
			return ""
		}
		table, err := os.ReadFile("/proc/self/mountinfo")
		if err != nil || unix.Stat(sourceOf(string(table), at), &st) != nil || st.Mode&unix.S_IFMT != unix.S_IFBLK {
			return ""
		}
		dev = st.Rdev
	}
	return fmt.Sprintf("/sys/dev/block/%d:%d", unix.Major(dev), unix.Minor(dev))
}

var unspace = strings.NewReplacer(`\040`, " ", `\011`, "\t", `\012`, "\n", `\134`, `\`)

func sourceOf(table, dir string) string {
	best, from := "", ""
	for line := range strings.Lines(table) {
		left, right, _ := strings.Cut(line, " - ")
		l, r := strings.Fields(left), strings.Fields(right)
		if len(l) < 5 || len(r) < 2 {
			continue
		}
		at := unspace.Replace(l[4])
		if len(at) >= len(best) && (at == dir || strings.HasPrefix(dir, strings.TrimSuffix(at, "/")+"/")) {
			best, from = at, unspace.Replace(r[1])
		}
	}
	if !strings.HasPrefix(from, "/dev/") {
		return ""
	}
	return from
}

func overUSB(block string, depth int) bool {
	at, err := filepath.EvalSymlinks(block)
	if err != nil {
		return false
	}
	if strings.Contains(at, "/usb") {
		return true
	}
	under, _ := filepath.Glob(filepath.Join(at, "slaves", "*"))
	return depth > 0 && slices.ContainsFunc(under, func(b string) bool { return overUSB(b, depth-1) })
}
