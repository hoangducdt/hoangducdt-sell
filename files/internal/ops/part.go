package ops

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"

	"golang.org/x/sys/unix"
)

const partPrefix = ".sell-part-"

const markAttr = "user.sell.part"

func IsPart(name string) bool {
	s, ok := strings.CutPrefix(name, partPrefix)
	if !ok || len(s) != 16 {
		return false
	}
	_, err := hex.DecodeString(s)
	return err == nil
}

var machine = sync.OnceValue(func() string {
	b, _ := os.ReadFile("/etc/machine-id")
	return strings.TrimSpace(string(b))
})

func markFor(fi os.FileInfo) string {
	st, ok := fi.Sys().(*syscall.Stat_t)
	if !ok {
		return ""
	}
	return machine() + ":" + strconv.FormatUint(st.Ino, 10)
}

func mark(f *os.File) {
	if fi, err := f.Stat(); err == nil {
		_ = unix.Fsetxattr(int(f.Fd()), markAttr, []byte(markFor(fi)), 0)
	}
}

func Unmark(f *os.File) error {
	err := unix.Fremovexattr(int(f.Fd()), markAttr)
	if err == nil || err == unix.ENODATA || err == unix.ENOTSUP || err == unix.EOPNOTSUPP {
		return nil
	}
	return err
}

func ownMark(f *os.File) bool {
	fi, err := f.Stat()
	if err != nil {
		return false
	}
	want := markFor(fi)
	buf := make([]byte, len(want)+1)
	n, err := unix.Fgetxattr(int(f.Fd()), markAttr, buf)
	return err == nil && want != "" && string(buf[:n]) == want
}

func Half(dir, name string) bool {
	return IsPart(name) && Marked(filepath.Join(dir, name))
}

func Marked(p string) bool {
	f, err := os.OpenFile(p, os.O_RDONLY|unix.O_NOFOLLOW|unix.O_NONBLOCK, 0)
	if err != nil {
		return false
	}
	defer f.Close()
	return ownMark(f)
}

func partName(dir string) string {
	var b [8]byte
	_, _ = rand.Read(b[:])
	return filepath.Join(dir, partPrefix+hex.EncodeToString(b[:]))
}

func newPart(dir string) (*os.File, error) {
	for {
		f, err := os.OpenFile(partName(dir), os.O_RDWR|os.O_CREATE|os.O_EXCL, 0o600)
		if errors.Is(err, os.ErrExist) {
			continue
		}
		if err != nil {
			return nil, err
		}
		_ = unix.Flock(int(f.Fd()), unix.LOCK_EX|unix.LOCK_NB)
		if _, err := os.Lstat(f.Name()); err == nil {
			mark(f)
			return f, nil
		}
		f.Close()
	}
}

func sweep(dir string) {
	d, err := os.Open(dir)
	if err != nil {
		return
	}
	names, _ := d.Readdirnames(-1)
	d.Close()
	for _, n := range names {
		if !IsPart(n) {
			continue
		}
		p := filepath.Join(dir, n)
		f, err := os.OpenFile(p, os.O_RDONLY|unix.O_NOFOLLOW|unix.O_NONBLOCK, 0)
		if err != nil {
			continue
		}
		fi, err := f.Stat()
		if err == nil && fi.Mode().IsRegular() && ownMark(f) && unix.Flock(int(f.Fd()), unix.LOCK_EX|unix.LOCK_NB) == nil {
			_ = os.Remove(p)
		}
		f.Close()
	}
}

func renameNew(from, to string) error {
	err := unix.Renameat2(unix.AT_FDCWD, from, unix.AT_FDCWD, to, unix.RENAME_NOREPLACE)
	if err == nil {
		return nil
	}
	if err == unix.EINVAL || err == unix.ENOSYS || err == unix.EOPNOTSUPP {
		if e := os.Link(from, to); e == nil {
			return os.Remove(from)
		} else if errors.Is(e, os.ErrExist) {
			return e
		}
		if _, e := os.Lstat(to); e == nil {
			return &os.LinkError{Op: "rename", Old: from, New: to, Err: unix.EEXIST}
		} else if !errors.Is(e, os.ErrNotExist) {
			return e
		}
		return os.Rename(from, to)
	}
	return &os.LinkError{Op: "rename", Old: from, New: to, Err: err}
}
