package ops

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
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
	return machineFrom("/etc/machine-id", "/proc/sys/kernel/random/boot_id")
})

func machineFrom(files ...string) string {
	for _, p := range files {
		b, _ := os.ReadFile(p)
		if id := strings.TrimSpace(string(b)); id != "" && id != "uninitialized" {
			return id
		}
	}
	return ""
}

var renumbers = func(p string) bool {
	var sf unix.Statfs_t
	return unix.Statfs(p, &sf) == nil && (sf.Type == unix.MSDOS_SUPER_MAGIC || sf.Type == unix.EXFAT_SUPER_MAGIC)
}

var lockPart = func(fd int) error { return unix.Flock(fd, unix.LOCK_EX|unix.LOCK_NB) }

func markFor(f *os.File) string {
	fi, err := f.Stat()
	if err != nil {
		return ""
	}
	st, ok := fi.Sys().(*syscall.Stat_t)
	var sf unix.Statfs_t
	id := machine()
	if !ok || id == "" || unix.Fstatfs(int(f.Fd()), &sf) != nil || sf.Fsid.Val == [2]int32{} {
		return ""
	}
	return id + ":" + fmt.Sprintf("%08x%08x", uint32(sf.Fsid.Val[0]), uint32(sf.Fsid.Val[1])) + ":" + strconv.FormatUint(st.Ino, 10)
}

func lockAndMark(f *os.File) {
	if lockPart(int(f.Fd())) != nil {
		return
	}
	if m := markFor(f); m != "" {
		_ = unix.Fsetxattr(int(f.Fd()), markAttr, []byte(m), 0)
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
	want := markFor(f)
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
	if f, err := unnamedPart(dir); err == nil {
		return f, nil
	}
	for {
		f, err := os.OpenFile(partName(dir), os.O_RDWR|os.O_CREATE|os.O_EXCL, 0o600)
		if errors.Is(err, os.ErrExist) {
			continue
		}
		if err != nil {
			return nil, err
		}
		if _, err := os.Lstat(f.Name()); err == nil {
			_ = f.Chmod(0o600)
			lockAndMark(f)
			return f, nil
		}
		f.Close()
	}
}

func unnamedPart(dir string) (*os.File, error) {
	fd, err := unix.Open(dir, unix.O_RDWR|unix.O_TMPFILE|unix.O_CLOEXEC, 0o600)
	if err != nil {
		return nil, err
	}
	tmp := os.NewFile(uintptr(fd), dir)
	defer tmp.Close()
	_ = tmp.Chmod(0o600)
	lockAndMark(tmp)
	for {
		p := partName(dir)
		err := unix.Linkat(unix.AT_FDCWD, "/proc/self/fd/"+strconv.Itoa(fd), unix.AT_FDCWD, p, unix.AT_SYMLINK_FOLLOW)
		if errors.Is(err, unix.EEXIST) {
			continue
		}
		if err != nil {
			return nil, err
		}
		kept, err := unix.FcntlInt(uintptr(fd), unix.F_DUPFD_CLOEXEC, 0)
		if err != nil {
			_ = os.Remove(p)
			return nil, err
		}
		return os.NewFile(uintptr(kept), p), nil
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
