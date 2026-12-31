package archive

import (
	"context"
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"time"

	"golang.org/x/sys/unix"

	"sell-files/internal/ops"
)

const (
	sevenTick  = 50 * time.Millisecond
	sevenSpare = 512 << 20
)

func sevenSpareFor(free, reserve int64) int64 { return max(0, min(sevenSpare, (free-reserve)/4)) }

func (u *unpack) sevenZip(in *os.File, password string) error {
	if password == "" {
		return ErrPassword
	}
	if err := u.empty(); err != nil {
		return err
	}
	if _, err := in.Seek(0, io.SeekStart); err != nil {
		return err
	}
	return u.sevenInto([]string{"--bind-fd", "4", "/out"}, []*os.File{in, u.lock}, password, "7z", "x", "-y", "-bso0", "-bsp0", "-o/out", "/dev/fd/3")
}

func (u *unpack) sevenInto(binds []string, held []*os.File, password string, argv ...string) error {
	free, err := room(u.lock, u.Reserve)
	if err != nil {
		return err
	}
	spare := sevenSpareFor(free, u.Reserve)
	run, stop := context.WithCancel(u.ctx)
	defer stop()
	c, err := boxed(run, binds, argv...)
	if err == ErrTool {
		return ErrLocked
	}
	if err != nil {
		return err
	}
	said := &notes{stop: stop, most: 1 << 30}
	c.Stdin, c.Stderr, c.ExtraFiles = secret(password), said, held
	if err := c.Start(); err != nil {
		return ErrTool
	}
	full := make(chan error, 1)
	go func() { full <- guard(run, stop, u.lock, u.Reserve+spare) }()
	waitErr := c.Wait()
	stop()
	if err := <-full; err != nil {
		return err
	}
	if err := u.ctx.Err(); err != nil {
		return err
	}
	verdict := said.verdict(waitErr != nil)
	if verdict == ErrPassword || errors.Is(verdict, unix.ENOSPC) {
		return verdict
	}
	if err := u.sift(); err != nil {
		return err
	}
	if waitErr != nil {
		return ErrBroken
	}
	return nil
}

func (u *unpack) empty() error {
	dir := u.lock.Name()
	list, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	for _, e := range list {
		if err := u.root.RemoveAll(e.Name()); err != nil {
			return err
		}
	}
	return nil
}

func (u *unpack) sift() error {
	mask, dir := umask(), u.lock.Name()
	return filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if e := u.ctx.Err(); e != nil {
			return e
		}
		if err != nil {
			return err
		}
		name, err := filepath.Rel(dir, p)
		if err != nil || name == "." {
			return err
		}
		switch d.Type() {
		case fs.ModeDir:
			return u.root.Chmod(name, 0o777&^mask|0o700)
		case fs.ModeSymlink:
			target, err := u.root.Readlink(name)
			if err != nil {
				return err
			}
			if !Inner(name, target) {
				u.fail(filepath.Join(u.from, name), ErrOutside)
				return u.root.Remove(name)
			}
			u.wide = u.wide || Wide(name, target)
		case 0:
			fi, err := u.root.Lstat(name)
			if err != nil {
				return err
			}
			if err := u.root.Chmod(name, (fi.Mode().Perm()|0o600)&^mask); err != nil {
				return err
			}
		default:
			u.fail(filepath.Join(u.from, name), ops.ErrSpecial)
			return u.root.Remove(name)
		}
		u.now.Files++
		return nil
	})
}
