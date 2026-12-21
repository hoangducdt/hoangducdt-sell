package place

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"golang.org/x/sys/unix"
)

var ErrDisk = errors.New("place: the disk that holds the files' contents is not mounted")

const (
	NoSpace     = "space"
	Unsupported = "unsupported"
	Denied      = "denied"
	Failed      = "failed"
)

const spare = 1 << 30

var (
	rename = os.Rename
	avail  = func(dir string) (int64, error) {
		var s unix.Statfs_t
		err := unix.Statfs(dir, &s)
		return int64(s.Bavail) * int64(s.Bsize), err
	}
	device = func(p string) (uint64, error) {
		fi, err := os.Stat(p)
		if err != nil {
			return 0, err
		}
		return uint64(fi.Sys().(*syscall.Stat_t).Dev), nil
	}
)

type record struct {
	Dir    string `json:"dir"`
	Root   string `json:"root,omitempty"`
	Moving string `json:"moving,omitempty"`
	Boot   string `json:"boot,omitempty"`
	Drop   string `json:"drop,omitempty"`
}

type Options struct {
	Record   string
	Default  string
	Mount    string
	Unsent   func() (bool, error)
	Progress func(to string, done, total int64)
}

type Result struct {
	Dir     string
	Problem string
	Err     error
	Left    error
}

func Beside(mount string) string {
	return filepath.Join(filepath.Dir(mount), "."+filepath.Base(mount)+"-data")
}

const markName = ".sell-place"

const MarkName = markName

func owner(dir string) string {
	if fi, err := os.Lstat(dir); err != nil || !fi.IsDir() {
		return ""
	}
	b, _ := os.ReadFile(filepath.Join(dir, markName))
	return string(b)
}

func account(o Options) string { return filepath.Base(filepath.Dir(o.Record)) }

func accountOf(m string) string {
	if strings.HasPrefix(m, "/") {
		return filepath.Base(filepath.Dir(m))
	}
	a, _, _ := strings.Cut(m, ":")
	return a
}

func myMark(o Options) (string, error) {
	file := filepath.Join(filepath.Dir(o.Record), "files-place.id")
	if b, err := os.ReadFile(file); err == nil && len(strings.TrimSpace(string(b))) > 0 {
		return account(o) + ":" + strings.TrimSpace(string(b)), nil
	} else if err != nil && !errors.Is(err, os.ErrNotExist) {
		return "", err
	}
	id := make([]byte, 16)
	if _, err := rand.Read(id); err != nil {
		return "", err
	}
	if err := os.MkdirAll(filepath.Dir(file), 0o700); err != nil {
		return "", err
	}
	if err := writeFileSynced(file, []byte(hex.EncodeToString(id)+"\n")); err != nil {
		return "", err
	}
	return myMark(o)
}

func writeFileSynced(file string, b []byte) error {
	f, err := os.CreateTemp(filepath.Dir(file), ".place-*")
	if err != nil {
		return err
	}
	_, err = f.Write(b)
	if err = errors.Join(err, f.Sync(), f.Close()); err == nil {
		err = os.Rename(f.Name(), file)
	}
	if err != nil {
		_ = os.Remove(f.Name())
	}
	return err
}

func ours(dir string, o Options) bool {
	w := owner(dir)
	if w == "" {
		return false
	}
	if m, err := myMark(o); err == nil && w == m {
		return true
	}
	return strings.HasPrefix(w, "/") && (w == o.Record || accountOf(w) == account(o) && !exists(w))
}

func theirs(dir string, o Options) bool {
	w := owner(dir)
	return w != "" && accountOf(w) != account(o)
}

func mark(dir string, o Options) error {
	if fi, err := os.Lstat(dir); err != nil || !fi.IsDir() {
		return fmt.Errorf("place: %s is not a folder: %v", dir, err)
	}
	m, err := myMark(o)
	if err != nil {
		return err
	}
	if owner(dir) == m {
		return nil
	}
	f, err := os.CreateTemp(dir, ".place-*")
	if err != nil {
		return err
	}
	_, err = f.WriteString(m)
	if err = errors.Join(err, f.Sync(), f.Close()); err == nil {
		err = os.Rename(f.Name(), filepath.Join(dir, markName))
	}
	if err != nil {
		_ = os.Remove(f.Name())
	}
	return err
}

var errMountInside = errors.New("place: another disk is mounted inside")

func RemoveTree(p string) error {
	root, err := device(p)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if err := filepath.WalkDir(p, func(q string, e fs.DirEntry, err error) error {
		if err != nil || !e.IsDir() {
			return err
		}
		if d, err := device(q); err != nil {
			return err
		} else if d != root {
			return fmt.Errorf("%w: %s", errMountInside, q)
		}
		return nil
	}); err != nil {
		return err
	}
	return os.RemoveAll(p)
}

func InsideContents(dir string) string {
	for p := filepath.Clean(dir); ; p = filepath.Dir(p) {
		if fi, err := os.Lstat(filepath.Join(p, markName)); err == nil && fi.Mode().IsRegular() {
			return p
		}
		if p == filepath.Dir(p) {
			return ""
		}
	}
}

func aside(p string) error {
	for n := 1; ; n++ {
		if a := fmt.Sprintf("%s.old%d", p, n); !exists(a) {
			return os.Rename(p, a)
		}
	}
}

var errShared = errors.New("place: the folder beside holds another drive's files")

func existing(p string) string {
	for p != "/" {
		if _, err := os.Stat(p); err == nil {
			return p
		}
		p = filepath.Dir(p)
	}
	return p
}

func rootOf(p string) string {
	p = existing(filepath.Dir(p))
	d, err := device(p)
	for err == nil && p != "/" {
		up := filepath.Dir(p)
		if u, err := device(up); err != nil || u != d {
			break
		}
		p = up
	}
	return p
}

func want(o Options) string {
	if o.Mount == "" {
		return ""
	}
	a, err := device(existing(filepath.Dir(o.Mount)))
	b, err2 := device(existing(o.Default))
	if err != nil || err2 != nil || a == b {
		return o.Default
	}
	return Beside(o.Mount)
}

func exists(p string) bool {
	_, err := os.Lstat(p)
	return err == nil
}

func load(o Options) (*record, error) {
	r := &record{Dir: o.Default}
	b, err := os.ReadFile(o.Record)
	if errors.Is(err, os.ErrNotExist) {
		return r, nil
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(b, r); err != nil || !filepath.IsAbs(r.Dir) {
		return nil, fmt.Errorf("place: %s is not readable: %v", o.Record, err)
	}
	return r, nil
}

func (r *record) save(file string) error {
	b, err := json.Marshal(r)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(file), 0o700); err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(file), ".place-*")
	if err != nil {
		return err
	}
	defer func() { _ = os.Remove(f.Name()) }()
	_, err = f.Write(b)
	if err := errors.Join(err, f.Sync(), f.Close()); err != nil {
		return err
	}
	if err := os.Rename(f.Name(), file); err != nil {
		return err
	}
	if err := syncDir(filepath.Dir(file)); err != nil {
		return unsynced{err}
	}
	return nil
}

type unsynced struct{ error }

func (u unsynced) Unwrap() error { return u.error }

func published(err error) bool {
	var u unsynced
	return err == nil || errors.As(err, &u)
}

var syncDir = func(p string) error {
	d, err := os.Open(p)
	if err != nil {
		return err
	}
	defer d.Close()
	return d.Sync()
}

func (r *record) away(o Options) bool { return r.Dir != o.Default && rootOf(r.Dir) != r.Root }

func Current(o Options) (string, error) {
	r, err := load(o)
	if err != nil {
		return "", err
	}
	if r.away(o) && (o.Mount == "" || r.Dir == Beside(o.Mount)) {
		return r.Dir, ErrDisk
	}
	return r.Dir, nil
}

func Open(ctx context.Context, o Options) (res Result, err error) {
	var left error
	defer func() {
		if err == nil && res.Left == nil {
			res.Left = left
		}
	}()
	r, err := load(o)
	if err != nil {
		return Result{}, err
	}
	if o.Mount != "" {
		if c := InsideContents(o.Mount); c != "" {
			return Result{}, fmt.Errorf("%w: %s is inside %s", errShared, o.Mount, c)
		}
	}
	if r.Moving != "" && exists(r.Moving) && ours(r.Moving, o) {
		old := r.Dir
		r.Dir, r.Root, r.Moving, r.Boot, r.Drop = r.Moving, rootOf(r.Moving), "", "", old
		if err := r.save(o.Record); err != nil {
			return Result{}, err
		}
	}
	if left, err = r.dropOrKeep(o); err != nil {
		return Result{}, err
	}
	if fi, err := os.Lstat(r.Dir); err == nil && fi.IsDir() {
		if theirs(r.Dir, o) {
			return Result{}, fmt.Errorf("%w: %s", errShared, r.Dir)
		}
		if err := mark(r.Dir, o); err != nil {
			return Result{}, err
		}
	}
	to := want(o)
	if r.Dir != o.Default && !r.away(o) && !exists(r.Dir) && o.Unsent != nil {
		if u, err := o.Unsent(); err != nil {
			return Result{}, err
		} else if u {
			return Result{}, ErrDisk
		}
	}
	if r.away(o) {
		if to == "" || r.Dir == Beside(o.Mount) {
			return Result{}, ErrDisk
		}
		if o.Unsent != nil {
			if u, err := o.Unsent(); err != nil {
				return Result{}, err
			} else if u {
				return Result{}, ErrDisk
			}
		}
		r = &record{Dir: filepath.Join(o.Default, "gone")}
	}
	if to == "" || to == r.Dir {
		return Result{Dir: r.Dir}, r.forget(o)
	}
	if fi, err := os.Lstat(r.Dir); err == nil && !fi.IsDir() {
		return Result{Dir: r.Dir}, nil
	}
	if err := r.forgetOther(o, to); err != nil {
		return Result{}, err
	}
	why, err := r.move(ctx, o, to)
	if err == nil {
		left, err := r.dropOrKeep(o)
		return Result{Dir: to, Left: left}, err
	}
	if ctx.Err() != nil {
		return Result{}, ctx.Err()
	}
	if !exists(r.Dir) {
		return Result{Dir: o.Default, Problem: why, Err: err}, (&record{Dir: o.Default}).save(o.Record)
	}
	if errors.Is(err, errShared) {
		return Result{Dir: r.Dir, Problem: why, Err: err}, nil
	}
	return Result{Dir: r.Dir, Problem: why, Err: err}, nil
}

func part(to string) string { return to + ".part" }

func (r *record) drop(o Options) error {
	if r.Drop == "" {
		return nil
	}
	if r.Drop != r.Dir && exists(r.Drop) {
		if owner(r.Dir) == "" && exists(r.Dir) {
			if err := mark(r.Dir, o); err != nil {
				return err
			}
		}
		if !ours(r.Dir, o) {
			return fmt.Errorf("place: %s is not there, %s kept", r.Dir, r.Drop)
		}
		if ours(r.Drop, o) {
			if err := RemoveTree(r.Drop); err != nil {
				return err
			}
		}
	}
	r.Drop = ""
	return r.save(o.Record)
}

func (r *record) dropOrKeep(o Options) (left, err error) {
	if err := r.drop(o); errors.Is(err, errMountInside) {
		return err, nil
	} else if err != nil {
		return nil, err
	}
	return nil, nil
}

func (r *record) forget(o Options) error {
	if r.Moving == "" {
		return nil
	}
	if p := part(r.Moving); ours(p, o) {
		if err := RemoveTree(p); err != nil {
			return err
		}
	}
	r.Moving, r.Boot = "", ""
	return r.save(o.Record)
}

func (r *record) forgetOther(o Options, to string) error {
	if r.Moving == to {
		return nil
	}
	return r.forget(o)
}

func (r *record) move(ctx context.Context, o Options, to string) (string, error) {
	if to != o.Default {
		if why, err := probe(filepath.Dir(to)); err != nil {
			return why, err
		}
	}
	if exists(to) {
		if theirs(to, o) {
			return Denied, fmt.Errorf("%w: %s", errShared, to)
		}
		if err := aside(to); err != nil {
			return Failed, err
		}
	}
	done := func() error {
		if err := syncDir(filepath.Dir(to)); err != nil {
			return err
		}
		n := record{Dir: to, Root: rootOf(to), Drop: r.Dir}
		err := n.save(o.Record)
		if published(err) {
			*r = n
			return nil
		}
		return err
	}
	if !exists(r.Dir) {
		if err := errors.Join(os.MkdirAll(to, 0o700), mark(to, o)); err != nil {
			return Failed, err
		}
		return Failed, done()
	}
	boot, _ := os.ReadFile("/proc/sys/kernel/random/boot_id")
	now := strings.TrimSpace(string(boot))
	if p := part(to); exists(p) {
		switch {
		case !ours(p, o):
			if err := aside(p); err != nil {
				return Failed, err
			}
		case r.Moving != to || (r.Boot != "synced" && r.Boot != now):
			if err := RemoveTree(p); err != nil {
				return Failed, err
			}
		}
	}
	m := *r
	m.Moving, m.Boot = to, now
	if err := m.save(o.Record); err != nil {
		return Failed, err
	}
	r.Moving, r.Boot = to, now
	err := rename(r.Dir, to)
	if err == nil {
		old := r.Dir
		if err := done(); err != nil {
			return Failed, errors.Join(err, os.Rename(to, old))
		}
		return "", nil
	}
	if !errors.Is(err, syscall.EXDEV) {
		return Failed, err
	}
	if !exists(part(to)) {
		if err := os.Mkdir(part(to), 0o700); err != nil {
			return Failed, err
		}
	}
	if err := mark(part(to), o); err != nil {
		return Failed, err
	}
	if err := copyTree(ctx, r.Dir, part(to), func(d, t int64) {
		if o.Progress != nil {
			o.Progress(to, d, t)
		}
	}); err != nil {
		if ctx.Err() != nil {
			if syncFS(part(to)) == nil {
				r.Boot = "synced"
				_ = r.save(o.Record)
			}
			return Failed, ctx.Err()
		}
		why := Failed
		if errors.Is(err, syscall.ENOSPC) || errors.Is(err, syscall.EDQUOT) {
			why = NoSpace
		}
		return why, errors.Join(err, r.forget(o))
	}
	if err := syncFS(part(to)); err != nil {
		return Failed, errors.Join(err, r.forget(o))
	}
	if err := os.Rename(part(to), to); err != nil {
		return Failed, errors.Join(err, r.forget(o))
	}
	if err := done(); err != nil {
		return Failed, errors.Join(err, os.Rename(to, part(to)))
	}
	return "", nil
}

func syncFS(p string) error {
	d, err := os.Open(p)
	if err != nil {
		return err
	}
	defer d.Close()
	return unix.Syncfs(int(d.Fd()))
}

func probe(dir string) (string, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return Denied, err
	}
	shared := func(fi fs.FileInfo) bool {
		st := fi.Sys().(*syscall.Stat_t)
		return fi.Mode().Perm()&0o002 != 0 || (int(st.Uid) != os.Getuid() && fi.Mode().Perm()&0o020 != 0)
	}
	fi, err := os.Lstat(dir)
	if err != nil {
		return Denied, err
	}
	if fi.Mode()&fs.ModeSymlink != 0 {
		up, err := os.Stat(filepath.Dir(dir))
		if err != nil {
			return Denied, err
		}
		if int(fi.Sys().(*syscall.Stat_t).Uid) != os.Getuid() || shared(up) {
			return Denied, fmt.Errorf("place: %s is a link others could change", dir)
		}
		if fi, err = os.Stat(dir); err != nil {
			return Denied, err
		}
	}
	if shared(fi) {
		return Denied, fmt.Errorf("place: others can write in %s", dir)
	}
	t, err := os.MkdirTemp(dir, ".sell-probe-")
	if err != nil {
		return Denied, err
	}
	defer func() { _ = os.RemoveAll(t) }()
	p := filepath.Join(t, "local:a!B")
	f, err := os.OpenFile(p, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return Unsupported, err
	}
	err = errors.Join(f.Truncate(64<<20), f.Close())
	if err != nil {
		return Unsupported, err
	}
	fi, err = os.Stat(p)
	if err != nil {
		return Unsupported, err
	}
	switch {
	case exists(filepath.Join(t, "LOCAL:A!b")):
		return Unsupported, fmt.Errorf("place: names in %s ignore case", dir)
	case fi.Sys().(*syscall.Stat_t).Blocks*512 > 1<<20:
		return Unsupported, fmt.Errorf("place: %s keeps no holes in files", dir)
	case fi.Mode().Perm() != 0o600:
		return Unsupported, fmt.Errorf("place: %s keeps no permissions", dir)
	}
	return "", nil
}

func used(fi fs.FileInfo) int64 { return fi.Sys().(*syscall.Stat_t).Blocks * 512 }

func same(a, b fs.FileInfo) bool {
	return b.Mode().IsRegular() && a.Size() == b.Size() && a.ModTime().Equal(b.ModTime())
}

func copyTree(ctx context.Context, from, to string, progress func(done, total int64)) error {
	var total, done int64
	walk := func(root string, f func(p, rel string, fi fs.FileInfo) error) error {
		dev, err := device(root)
		if err != nil {
			return err
		}
		return filepath.WalkDir(root, func(p string, e fs.DirEntry, err error) error {
			if err == nil {
				err = ctx.Err()
			}
			if err == nil && e.IsDir() {
				var d uint64
				if d, err = device(p); err == nil && d != dev {
					err = fmt.Errorf("%w: %s", errMountInside, p)
				}
			}
			if err != nil {
				return err
			}
			fi, err := e.Info()
			if err != nil {
				return err
			}
			rel, err := filepath.Rel(root, p)
			if err != nil {
				return err
			}
			return f(p, rel, fi)
		})
	}
	var need int64
	if err := walk(from, func(_, rel string, fi fs.FileInfo) error {
		if fi.Mode().IsRegular() && rel != markName {
			total += used(fi)
			if there, err := os.Lstat(filepath.Join(to, rel)); err != nil || !same(fi, there) {
				need += used(fi)
			}
		}
		return nil
	}); err != nil {
		return err
	}
	free, err := avail(filepath.Dir(to))
	if err != nil {
		return err
	}
	if free < need+spare {
		return fmt.Errorf("place: %d bytes free, %d needed: %w", free, need+spare, syscall.ENOSPC)
	}
	last := time.Time{}
	tell := func(n int64) {
		done += n
		if time.Since(last) > 200*time.Millisecond {
			last = time.Now()
			progress(done, total)
		}
	}
	tell(0)
	if err := walk(from, func(p, rel string, fi fs.FileInfo) error {
		dst := filepath.Join(to, rel)
		switch {
		case fi.IsDir():
			return os.MkdirAll(dst, 0o700)
		case !fi.Mode().IsRegular() || rel == markName:
			return nil
		}
		if there, err := os.Lstat(dst); err == nil && same(fi, there) {
			tell(used(fi))
			return nil
		}
		return copyFile(ctx, p, dst, fi, tell)
	}); err != nil {
		return err
	}
	if err := walk(to, func(p, rel string, fi fs.FileInfo) error {
		if rel == "." || rel == markName {
			return nil
		}
		if _, err := os.Lstat(filepath.Join(from, rel)); !errors.Is(err, os.ErrNotExist) {
			return err
		}
		if err := RemoveTree(p); err != nil {
			return err
		}
		if fi.IsDir() {
			return filepath.SkipDir
		}
		return nil
	}); err != nil {
		return err
	}
	return walk(from, func(_, rel string, fi fs.FileInfo) error {
		if !fi.Mode().IsRegular() || rel == markName {
			return nil
		}
		there, err := os.Lstat(filepath.Join(to, rel))
		if err != nil {
			return err
		}
		if !same(fi, there) {
			return fmt.Errorf("place: %s was not copied whole", rel)
		}
		return nil
	})
}

func copyFile(ctx context.Context, from, to string, fi fs.FileInfo, tell func(int64)) (err error) {
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(to, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	defer func() {
		if err = errors.Join(err, out.Close()); err == nil {
			err = os.Chtimes(to, time.Time{}, fi.ModTime())
		}
	}()
	if err := out.Truncate(fi.Size()); err != nil {
		return err
	}
	const chunk = 16 << 20
	for at := int64(0); at < fi.Size(); {
		start, err := in.Seek(at, unix.SEEK_DATA)
		if errors.Is(err, syscall.ENXIO) {
			return nil
		}
		if err != nil {
			return err
		}
		end, err := in.Seek(start, unix.SEEK_HOLE)
		if err != nil {
			return err
		}
		if _, err := in.Seek(start, io.SeekStart); err != nil {
			return err
		}
		if _, err := out.Seek(start, io.SeekStart); err != nil {
			return err
		}
		for start < end {
			if err := ctx.Err(); err != nil {
				return err
			}
			n, err := io.CopyN(out, in, min(chunk, end-start))
			if err != nil {
				return err
			}
			start += n
			tell(n)
		}
		at = end
	}
	return nil
}
