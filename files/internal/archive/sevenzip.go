package archive

import (
	"context"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"

	"sell-files/internal/ops"
)

func (t *Task) sevenZip(ctx context.Context, in *os.File, src, dir, password string) error {
	if password == "" {
		return ErrPassword
	}
	if err := empty(dir); err != nil {
		return err
	}
	if _, err := in.Seek(0, io.SeekStart); err != nil {
		return err
	}
	run, stop := context.WithCancel(ctx)
	defer stop()
	c, err := boxed(run, []string{"--bind", dir, "/out"}, "7z", "x", "-y", "-bso0", "-bsp0", "-o/out", "/dev/fd/3")
	if err == ErrTool {
		return ErrLocked
	}
	if err != nil {
		return err
	}
	said := &notes{stop: stop, most: 1 << 30}
	c.Stdin, c.Stderr, c.ExtraFiles = secret(password), said, []*os.File{in}
	if err := c.Start(); err != nil {
		return ErrTool
	}
	full := make(chan error, 1)
	go func() {
		tick := time.NewTicker(500 * time.Millisecond)
		defer tick.Stop()
		for {
			select {
			case <-run.Done():
				full <- nil
				return
			case <-tick.C:
				if err := space(dir, t.Reserve); err != nil {
					full <- err
					stop()
					return
				}
			}
		}
	}()
	waitErr := c.Wait()
	stop()
	if err := <-full; err != nil {
		return err
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	if waitErr != nil {
		if strings.Contains(said.text.String(), "Wrong password") {
			return ErrPassword
		}
		if err := said.verdict(true); err != ErrLocked {
			return err
		}
		return ErrBroken
	}
	return t.sift(src, dir)
}

func empty(dir string) error {
	list, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	for _, e := range list {
		if err := os.RemoveAll(filepath.Join(dir, e.Name())); err != nil {
			return err
		}
	}
	return nil
}

func (t *Task) sift(src, dir string) error {
	mask := umask()
	return filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		name, err := filepath.Rel(dir, p)
		if err != nil || name == "." {
			return err
		}
		switch d.Type() {
		case fs.ModeDir:
			return os.Chmod(p, 0o777&^mask|0o700)
		case fs.ModeSymlink:
			target, err := os.Readlink(p)
			if err != nil {
				return err
			}
			if !Inner(name, target) {
				t.fail(filepath.Join(src, name), ErrOutside)
				return os.Remove(p)
			}
		case 0:
			fi, err := d.Info()
			if err != nil {
				return err
			}
			if err := os.Chmod(p, (fi.Mode().Perm()|0o600)&^mask); err != nil {
				return err
			}
		default:
			t.fail(filepath.Join(src, name), ops.ErrSpecial)
			return os.Remove(p)
		}
		t.now.Files++
		return nil
	})
}
