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
	"syscall"

	"golang.org/x/sys/unix"


	"sell-onedrive/internal/place"
	"sell-onedrive/internal/remote"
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
	Skipped        []string // links, devices, folders of another disk…: left where they were
	Left           []string // names OneDrive refuses ("a:b", "desktop.ini"…): left where they were
}

// onSameDisk: p is on the file system of root (a folder of another disk mounted inside is not walked —
// audit 6.159.10 F-R2-05)
func onSameDisk(root, p string) bool {
	var a, b syscall.Stat_t
	if syscall.Lstat(root, &a) != nil || syscall.Lstat(p, &b) != nil {
		return false
	}
	return a.Dev == b.Dev
}

var sameDisk = onSameDisk // (tests)

// isContents: p holds a drive's downloaded files (place's mark in it; also its copy being made, and one set
// aside) — never moved by a backup (audit 6.160.8 R1-04)
func isContents(p string) bool {
	_, err := os.Lstat(filepath.Join(p, place.MarkName))
	return err == nil
}

// refused: a part of rel the drive does not take as a name (its own rules: audit 6.160.8 R3-H8)
func refused(rules remote.Names, rel string) bool {
	for _, part := range strings.Split(rel, string(filepath.Separator)) {
		if rules.Check(part) != nil {
			return true
		}
	}
	return false
}

// Move moves what src holds into dst (merged). Each file is copied whole and synced before its original
// goes; a name dst already has is kept and the moved file renamed "name (host).ext". Folders emptied are
// removed, src itself stays. progress(done, total) after each file.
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
		case d.IsDir() && isContents(p): // (a drive's downloaded files, maybe the only copy of what it did not send)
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
			// the name is taken under another case (OneDrive's names ignore case): the host's name
			if to, renamed, err = free(j.to, host, true); err == nil {
				err = moveFile(j.from, to)
			}
		}
		if errors.Is(err, syscall.EINVAL) { // refused by the drive after all: left, the rest goes on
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
	for i := len(dirs) - 1; i >= 0; i-- { // deepest first; one still holding something stays
		_ = os.Remove(dirs[i])
	}
	return res, nil
}

// free is a path for a file at p: p itself, or "name (host).ext" (then "name (host 2).ext"…) when taken.
// taken: p is known to be taken (the drive said so) even when it looks free.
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

var rename = os.Rename // (tests: another file system)

// moveFile: a rename when it can (same file system), else a copy: into a hidden part beside it, synced and
// its size checked, then renamed to the name — a copy cut short (the daemon stopped, the machine off) is
// never there under the file's name to be uploaded as is (audit 6.159.10 F-27); the next run drops the
// part and copies again. The original goes last.
func moveFile(from, to string) error {
	if err := os.MkdirAll(filepath.Dir(to), 0o755); err != nil {
		return err
	}
	// (another file system: copied; any other failure — a name taken or refused — is the caller's)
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
	_ = os.Remove(part) // (left by a run cut short: ours)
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
		// never over a file there (the drive also says "exists" for a name it sees as the same)
		err = unix.Renameat2(unix.AT_FDCWD, part, unix.AT_FDCWD, to, unix.RENAME_NOREPLACE)
	}
	if err != nil {
		_ = os.Remove(part)
		return err
	}
	return os.Remove(from)
}

// PartSuffix ends the hidden name of a file being copied in (".name.ext.sell-part").
const PartSuffix = ".sell-part"
