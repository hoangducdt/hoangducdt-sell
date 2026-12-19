// Package backup moves the user's Desktop / Documents / Pictures into OneDrive, as OneDrive's own folder
// backup on Windows (docs/6.159.11.8-onedrive-folder-backup.md): the files go into the mount's folder of
// the same name and the XDG user folder points there, so apps save straight into OneDrive.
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
)

// Folders backed up, by their XDG key, with the name of their folder in OneDrive (OneDrive's own).
var Folders = []struct{ Key, Name string }{
	{"DESKTOP", "Desktop"}, {"DOCUMENTS", "Documents"}, {"PICTURES", "Pictures"},
}

// ReadUserDirs reads ~/.config/user-dirs.dirs: key (DESKTOP…) → absolute path. A key set to $HOME itself
// (XDG's "none") is left out.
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

// Result of a move.
type Result struct {
	Moved, Renamed int
	Skipped        []string // links, devices…: left where they were
}

// Move moves what src holds into dst (merged). Each file is copied whole and synced before its original
// goes; a name dst already has is kept and the moved file renamed "name (host).ext". Folders emptied are
// removed, src itself stays. progress(done, total) after each file.
func Move(ctx context.Context, src, dst, host string, progress func(done, total int)) (Result, error) {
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
		case d.IsDir():
			dirs = append(dirs, p)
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
		to, renamed, err := free(j.to, host)
		if err != nil {
			return res, err
		}
		if err := moveFile(j.from, to); err != nil {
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
	for i := len(dirs) - 1; i >= 0; i-- { // deepest first; one still holding something stays
		_ = os.Remove(dirs[i])
	}
	return res, nil
}

// free is a path for a file at p: p itself, or "name (host).ext" (then "name (host 2).ext"…) when taken.
func free(p, host string) (string, bool, error) {
	if _, err := os.Lstat(p); errors.Is(err, os.ErrNotExist) {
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

var rename = os.Rename // (tests: another file system)

// moveFile: a rename when it can (same file system), else copy + sync + check the size, then remove.
func moveFile(from, to string) error {
	if err := os.MkdirAll(filepath.Dir(to), 0o755); err != nil {
		return err
	}
	if err := rename(from, to); err == nil {
		return nil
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
	out, err := os.OpenFile(to, os.O_CREATE|os.O_EXCL|os.O_WRONLY, fi.Mode().Perm())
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
	if err != nil {
		_ = os.Remove(to)
		return err
	}
	_ = os.Chtimes(to, fi.ModTime(), fi.ModTime())
	return os.Remove(from)
}
