package backup

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"syscall"

	"golang.org/x/sys/unix"

	"sell-onedrive/internal/place"
	"sell-onedrive/internal/remote"
)

var Folders = []struct{ Key, Name string }{
	{"DESKTOP", "Desktop"}, {"DOCUMENTS", "Documents"}, {"PICTURES", "Pictures"},
}

func ReadUserDirs(path, home string) map[string]string {
	out := map[string]string{}
	f, err := os.Open(path)
	if err != nil {
		return out
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		k, v, ok := strings.Cut(line, "=")
		if !ok || strings.HasPrefix(line, "#") || !strings.HasPrefix(k, "XDG_") || !strings.HasSuffix(k, "_DIR") {
			continue
		}
		v = strings.Trim(v, `"`)
		if rest, ok := strings.CutPrefix(v, "$HOME"); ok {
			v = home + rest
		}
		v = filepath.Clean(v)
		if !filepath.IsAbs(v) || v == filepath.Clean(home) {
			continue
		}
		out[strings.TrimSuffix(strings.TrimPrefix(k, "XDG_"), "_DIR")] = v
	}
	return out
}

type Result struct {
	Moved, Renamed int
	Skipped        []string
	Left           []string
}

func onSameDisk(root, p string) bool {
	var a, b syscall.Stat_t
	if syscall.Lstat(root, &a) != nil || syscall.Lstat(p, &b) != nil {
		return false
	}
	return a.Dev == b.Dev
}

var sameDisk = onSameDisk

func isContents(p string) bool {
	_, err := os.Lstat(filepath.Join(p, place.MarkName))
	return err == nil
}

func refused(rules remote.Names, rel string) bool {
	for _, part := range strings.Split(rel, string(filepath.Separator)) {
		if rules.Check(part) != nil {
			return true
		}
	}
	return false
}

func Move(ctx context.Context, src, dst, host string, rules remote.Names, progress func(done, total int)) (Result, error) {
	var res Result
	type job struct{ from, to string }
	var jobs []job
	var dirs []string
	err := filepath.WalkDir(src, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(src, p)
		if rel == "." {
			return nil
		}
		switch {
		case d.IsDir() && !sameDisk(src, p):
			res.Skipped = append(res.Skipped, rel)
			return filepath.SkipDir
		case d.IsDir() && isContents(p):
			res.Skipped = append(res.Skipped, rel)
			return filepath.SkipDir
		case d.IsDir() && refused(rules, rel):
			res.Left = append(res.Left, rel)
			return filepath.SkipDir
		case d.IsDir():
			dirs = append(dirs, p)
		case d.Type().IsRegular() && refused(rules, rel):
			res.Left = append(res.Left, rel)
		case d.Type().IsRegular():
			jobs = append(jobs, job{p, filepath.Join(dst, rel)})
		default:
			res.Skipped = append(res.Skipped, rel)
		}
		return nil
	})
	if err != nil {
		return res, err
	}
	for i, j := range jobs {
		if err := ctx.Err(); err != nil {
			return res, err
		}
		to, renamed, err := free(j.to, host, false)
		if err != nil {
			return res, err
		}
		err = moveFile(j.from, to)
		if errors.Is(err, fs.ErrExist) {
			if to, renamed, err = free(j.to, host, true); err == nil {
				err = moveFile(j.from, to)
			}
		}
		if errors.Is(err, syscall.EINVAL) {
			res.Left = append(res.Left, strings.TrimPrefix(j.from, src+string(filepath.Separator)))
			continue
		}
		if err != nil {
			return res, fmt.Errorf("%s: %w", j.from, err)
		}
		res.Moved++
		if renamed {
			res.Renamed++
		}
		if progress != nil {
			progress(i+1, len(jobs))
		}
	}
	for i := len(dirs) - 1; i >= 0; i-- {
		_ = os.Remove(dirs[i])
	}
	return res, nil
}

func free(p, host string, taken bool) (string, bool, error) {
	if _, err := os.Lstat(p); !taken && errors.Is(err, os.ErrNotExist) {
		return p, false, nil
	}
	ext := filepath.Ext(p)
	base := strings.TrimSuffix(p, ext)
	for n := 1; n < 1000; n++ {
		tag := host
		if n > 1 {
			tag = fmt.Sprintf("%s %d", host, n)
		}
		q := fmt.Sprintf("%s (%s)%s", base, tag, ext)
		if _, err := os.Lstat(q); errors.Is(err, os.ErrNotExist) {
			return q, true, nil
		}
	}
	return "", false, fmt.Errorf("%s: no free name", p)
}

var rename = os.Rename

func moveFile(from, to string) error {
	if err := os.MkdirAll(filepath.Dir(to), 0o755); err != nil {
		return err
	}
	if err := rename(from, to); !errors.Is(err, syscall.EXDEV) {
		return err
	}
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	fi, err := in.Stat()
	if err != nil {
		return err
	}
	part := filepath.Join(filepath.Dir(to), "."+filepath.Base(to)+PartSuffix)
	_ = os.Remove(part)
	out, err := os.OpenFile(part, os.O_CREATE|os.O_EXCL|os.O_WRONLY, fi.Mode().Perm())
	if err != nil {
		return err
	}
	n, err := io.Copy(out, in)
	if err == nil {
		err = out.Sync()
	}
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	if err == nil && n != fi.Size() {
		err = fmt.Errorf("copied %d of %d bytes", n, fi.Size())
	}
	if err == nil {
		_ = os.Chtimes(part, fi.ModTime(), fi.ModTime())
		err = unix.Renameat2(unix.AT_FDCWD, part, unix.AT_FDCWD, to, unix.RENAME_NOREPLACE)
	}
	if err != nil {
		_ = os.Remove(part)
		return err
	}
	return os.Remove(from)
}

const PartSuffix = ".sell-part"
