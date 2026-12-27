package ops

import (
	"errors"
	"os"
	"time"

	"golang.org/x/sys/unix"
)

var ErrSpecial = errSpecial

func PartName(dir string) string { return partName(dir) }

func RenameNew(from, to string) error { return renameNew(from, to) }

func Stops(err error) bool { return stops(err) }

func NewPart(dir string) (*os.File, error) { return newPart(dir) }

func Settle(f *os.File) error { return settle(f) }

func Place(from, to string) (string, error) {
	want := to
	for {
		err := renameNew(from, to)
		if !errors.Is(err, os.ErrExist) {
			return to, err
		}
		to = FreeName(want)
	}
}

func SettleAll(dir *os.File) error {
	err := unix.Syncfs(int(dir.Fd()))
	if errors.Is(err, unix.EINVAL) || errors.Is(err, unix.ENOTSUP) || errors.Is(err, unix.ENOSYS) {
		return nil
	}
	return err
}

func NewPartDir(dir string) (*os.File, error) {
	SweepDirs(dir)
	for {
		p := partName(dir)
		if err := os.Mkdir(p, 0o700); errors.Is(err, os.ErrExist) {
			continue
		} else if err != nil {
			return nil, err
		}
		f, err := os.Open(p)
		if err != nil {
			_ = os.Remove(p)
			return nil, err
		}
		_ = unix.Flock(int(f.Fd()), unix.LOCK_EX|unix.LOCK_NB)
		return f, nil
	}
}

func SweepDirs(dir string) {
	list, err := os.ReadDir(dir)
	if err != nil {
		return
	}
	for _, e := range list {
		if !e.IsDir() || !IsPart(e.Name()) {
			continue
		}
		p := dir + "/" + e.Name()
		f, err := os.OpenFile(p, os.O_RDONLY|unix.O_NOFOLLOW|unix.O_DIRECTORY, 0)
		if err != nil {
			continue
		}
		fi, err := f.Stat()
		if err == nil && time.Since(fi.ModTime()) > time.Minute && unix.Flock(int(f.Fd()), unix.LOCK_EX|unix.LOCK_NB) == nil {
			_ = os.RemoveAll(p)
		}
		f.Close()
	}
}
