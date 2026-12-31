package ops

import (
	"bytes"
	"context"
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"

	"sell-files/internal/paths"

	"golang.org/x/sys/unix"
)

type Clash struct {
	From, To   string
	Dir        bool
	CanReplace bool
}

type Choice struct {
	Do  string
	All bool
}

const (
	Skip    = "skip"
	Replace = "replace"
	Both    = "both"
	Stop    = "stop"
)

type Progress struct {
	Bytes, AllBytes int64
	Files, AllFiles int64
	Name            string
}

type Failure struct {
	Path string
	Code string
}

type Pair struct{ From, To string }

type Result struct {
	Made      []Pair
	Failed    []Failure
	Skipped   int
	Cancelled bool
}

type Job struct {
	Ask    func(context.Context, Clash) Choice
	Report func(Progress)
	Names  map[string]string

	ctx     context.Context
	now     Progress
	res     Result
	always  *Choice
	swept   map[string]bool
	durable bool
	copied  []copiedItem
	crossed func(from, to string) error
	landed  func(to string)
	flush   func(fd int) error
	fresh   []string
	wrote   int
	loose   func(dir string) bool
	settle  func(*os.File) error
}

const settleFrom = 1 << 20

type copiedItem struct {
	path string
	info fs.FileInfo
	to   string
	made fs.FileInfo
}

func (j *Job) begin(ctx context.Context) {
	j.ctx, j.swept = ctx, map[string]bool{}
	if j.crossed == nil {
		j.crossed = renameNew
	}
	if j.flush == nil {
		j.flush = unix.Syncfs
	}
	if j.loose == nil {
		j.loose = looseOrder
	}
	if j.settle == nil {
		j.settle = settle
	}
}

func (j *Job) Copy(ctx context.Context, src []string, dir string) Result {
	j.begin(ctx)
	disk, unread := os.Open(dir)
	if unread == nil {
		defer disk.Close()
	}
	for _, s := range src {
		j.scan(s)
	}
	for _, s := range src {
		if !j.each(s, dir, func(to string) error { return j.copyAny(s, to, true) }) {
			break
		}
	}
	if !j.res.Cancelled && unread == nil {
		j.reached(j.flush(int(disk.Fd())))
	}
	return j.res
}

func (j *Job) reached(err error) {
	if err == nil || errors.Is(err, unix.ENOSYS) || errors.Is(err, unix.EOPNOTSUPP) || errors.Is(err, unix.EINVAL) {
		return
	}
	for _, s := range j.fresh {
		if slices.ContainsFunc(j.res.Failed, func(f Failure) bool { return f.Path == s }) {
			continue
		}
		j.res.Failed = append(j.res.Failed, Failure{s, Code(err)})
	}
	j.res.Made = nil
}

func (j *Job) Move(ctx context.Context, src []string, dir string) Result {
	j.begin(ctx)
	for _, s := range src {
		if sameFile(filepath.Dir(s), dir) {
			continue
		}
		if !j.each(s, dir, func(to string) error { return j.moveAny(s, to, true) }) {
			break
		}
	}
	return j.res
}

func (j *Job) each(src, dir string, do func(to string) error) bool {
	err, wrote := inside(src, dir), j.wrote
	if err == nil {
		name := filepath.Base(src)
		if n, ok := j.Names[src]; ok {
			name = n
		}
		err = do(filepath.Join(dir, name))
	}
	if j.wrote != wrote {
		j.fresh = append(j.fresh, src)
	}
	return j.note(src, err)
}

func (j *Job) note(src string, err error) bool {
	if err == nil {
		return true
	}
	if errors.Is(err, errStopped) {
		return false
	}
	if Code(err) == "cancelled" {
		j.res.Cancelled = true
		return false
	}
	j.res.Failed = append(j.res.Failed, Failure{src, Code(err)})
	return !stops(err)
}

func sameFile(a, b string) bool {
	x, err := os.Stat(a)
	if err != nil {
		return false
	}
	y, err := os.Stat(b)
	return err == nil && os.SameFile(x, y)
}

func inside(src, dir string) error {
	fi, err := os.Lstat(src)
	if err != nil || !fi.IsDir() {
		return err
	}
	at, err := filepath.EvalSymlinks(dir)
	if err != nil {
		return err
	}
	for {
		if d, err := os.Stat(at); err == nil && os.SameFile(d, fi) {
			return errInside
		}
		up := filepath.Dir(at)
		if up == at {
			return nil
		}
		at = up
	}
}

func (j *Job) scan(p string) {
	_ = filepath.WalkDir(p, func(_ string, d fs.DirEntry, err error) error {
		if j.ctx.Err() != nil {
			return filepath.SkipAll
		}
		if err != nil {
			return nil
		}
		if d.Type().IsRegular() {
			if fi, err := d.Info(); err == nil {
				j.now.AllBytes += fi.Size()
			}
		}
		if !d.IsDir() {
			j.now.AllFiles++
		}
		return nil
	})
}

func (j *Job) report() {
	if j.Report != nil {
		j.Report(j.now)
	}
}

func FreeName(p string) string {
	dir, name := filepath.Split(p)
	base, ext := paths.SplitExt(name)
	for n := 2; ; n++ {
		q := filepath.Join(dir, base+" ("+strconv.Itoa(n)+")"+ext)
		if _, err := os.Lstat(q); errors.Is(err, fs.ErrNotExist) {
			return q
		} else if err != nil {
			return q
		}
	}
}

func (j *Job) resolve(src, to string, fi fs.FileInfo) (string, bool, error) {
	old, err := os.Lstat(to)
	if errors.Is(err, fs.ErrNotExist) {
		return to, false, nil
	}
	if err != nil {
		return "", false, err
	}
	if os.SameFile(old, fi) {
		if sameFile(filepath.Dir(src), filepath.Dir(to)) {
			return FreeName(to), false, nil
		}
		return "", false, errSame
	}
	c := Clash{From: src, To: to, Dir: fi.IsDir() && old.IsDir(), CanReplace: fi.IsDir() == old.IsDir()}
	pick := Choice{Do: Skip}
	if j.always != nil && (c.CanReplace || j.always.Do != Replace) {
		pick = *j.always
	} else if j.Ask != nil {
		pick = j.Ask(j.ctx, c)
		if pick.All {
			j.always = &pick
		}
	}
	if err := j.ctx.Err(); err != nil {
		return "", false, err
	}
	switch pick.Do {
	case Replace:
		if !c.CanReplace {
			return "", false, errType
		}
		return to, true, nil
	case Both:
		return FreeName(to), false, nil
	case Stop:
		return "", false, context.Canceled
	}
	j.res.Skipped++
	return "", false, nil
}

func (j *Job) made(top bool, from, to string) {
	if top {
		j.res.Made = append(j.res.Made, Pair{from, to})
	}
}

func (j *Job) copyAny(src, want string, top bool) error {
	if err := j.ctx.Err(); err != nil {
		return err
	}
	fi, err := os.Lstat(src)
	if err != nil {
		return err
	}
	for {
		to, over, err := j.resolve(src, want, fi)
		if err != nil || to == "" {
			return err
		}
		switch mode := fi.Mode(); {
		case mode.IsDir():
			err = j.copyDir(src, to, fi, over)
		case mode.IsRegular():
			err = j.copyFile(src, to, over)
		case mode&fs.ModeSymlink != 0:
			err = j.copyLink(src, to, over, fi)
		default:
			return errSpecial
		}
		if !over && errors.Is(err, fs.ErrExist) {
			continue
		}
		if err == nil && !over {
			j.made(top, src, to)
		}
		return err
	}
}

func (j *Job) copyDir(src, to string, fi fs.FileInfo, over bool) error {
	list, err := os.ReadDir(src)
	if err != nil {
		return err
	}
	if !over {
		if err := os.Mkdir(to, 0o700); err != nil {
			return err
		}
		j.wrote++
		defer func() {
			_ = os.Chmod(to, fi.Mode()&(fs.ModePerm|fs.ModeSticky))
			_ = os.Chtimes(to, time.Time{}, fi.ModTime())
		}()
	}
	for _, d := range list {
		p := filepath.Join(src, d.Name())
		if !j.note(p, j.copyAny(p, filepath.Join(to, d.Name()), false)) {
			return errStopped
		}
	}
	if j.durable {
		if err := settleDir(to); err != nil {
			return err
		}
		if err := settleDir(filepath.Dir(to)); err != nil {
			return err
		}
		j.copied = append(j.copied, copiedItem{path: src, info: fi, to: to})
	}
	return nil
}

func (j *Job) copyLink(src, to string, over bool, fi fs.FileInfo) error {
	target, err := os.Readlink(src)
	if err != nil {
		return err
	}
	at := to
	if over {
		at = partName(filepath.Dir(to))
	}
	if err := os.Symlink(target, at); err != nil {
		return err
	}
	if over {
		if err := os.Rename(at, to); err != nil {
			_ = os.Remove(at)
			return err
		}
	}
	if j.durable {
		j.land(to)
	}
	ts := unix.NsecToTimespec(fi.ModTime().UnixNano())
	_ = unix.UtimesNanoAt(unix.AT_FDCWD, to, []unix.Timespec{ts, ts}, unix.AT_SYMLINK_NOFOLLOW)
	j.now.Files++
	j.wrote++
	if j.durable {
		made, err := os.Lstat(to)
		if err != nil {
			return err
		}
		j.copied = append(j.copied, copiedItem{src, fi, to, made})
	}
	return nil
}

func (j *Job) land(to string) {
	if j.landed != nil {
		j.landed(to)
	}
}

func (c copiedItem) safeToRemove(ctx context.Context) bool {
	now, err := os.Lstat(c.path)
	if err != nil {
		return false
	}
	there, err := os.Lstat(c.to)
	if err != nil || now.Mode().Type() != there.Mode().Type() {
		return false
	}
	if now.IsDir() {
		return true
	}
	if !os.SameFile(c.info, now) {
		if !renumbers(c.path) || now.Size() != c.info.Size() || !now.ModTime().Equal(c.info.ModTime()) || now.Mode() != c.info.Mode() {
			return false
		}
		return sameBytes(ctx, c.path, c.to, now, there)
	}
	if c.made != nil && now.Mode()&fs.ModeSymlink == 0 && unchanged(c.info, now) && sameCtime(c.info, now) && sameCopy(c.made, there) {
		return true
	}
	return sameBytes(ctx, c.path, c.to, now, there)
}

func sameCtime(a, b fs.FileInfo) bool {
	x, ok1 := a.Sys().(*syscall.Stat_t)
	y, ok2 := b.Sys().(*syscall.Stat_t)
	return ok1 && ok2 && x.Ctim == y.Ctim
}

func ended(err error) bool {
	return errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF)
}

func sameBytes(ctx context.Context, a, b string, x, y fs.FileInfo) bool {
	if x.Mode()&fs.ModeSymlink != 0 {
		p, err1 := os.Readlink(a)
		q, err2 := os.Readlink(b)
		return err1 == nil && err2 == nil && p == q
	}
	if !x.Mode().IsRegular() || x.Size() != y.Size() {
		return false
	}
	f, err := os.OpenFile(a, os.O_RDONLY|unix.O_NOFOLLOW|unix.O_NONBLOCK, 0)
	if err != nil {
		return false
	}
	defer f.Close()
	g, err := os.OpenFile(b, os.O_RDONLY|unix.O_NOFOLLOW|unix.O_NONBLOCK, 0)
	if err != nil {
		return false
	}
	defer g.Close()
	p, q := make([]byte, 1<<16), make([]byte, 1<<16)
	for {
		if ctx.Err() != nil {
			return false
		}
		n, err1 := io.ReadFull(f, p)
		m, err2 := io.ReadFull(g, q)
		if n != m || !bytes.Equal(p[:n], q[:m]) {
			return false
		}
		if err1 != nil || err2 != nil {
			return ended(err1) && ended(err2)
		}
	}
}

func sameCopy(a, b fs.FileInfo) bool {
	x, ok1 := a.Sys().(*syscall.Stat_t)
	y, ok2 := b.Sys().(*syscall.Stat_t)
	return ok1 && ok2 && unchanged(a, b) && x.Ctim == y.Ctim
}

func unchanged(a, b fs.FileInfo) bool {
	return os.SameFile(a, b) && a.Size() == b.Size() && a.ModTime().Equal(b.ModTime()) && a.Mode() == b.Mode()
}

func (j *Job) copyFile(src, to string, over bool) (err error) {
	in, err := os.OpenFile(src, os.O_RDONLY|unix.O_NOFOLLOW|unix.O_NONBLOCK, 0)
	if err != nil {
		return err
	}
	defer in.Close()
	fi, err := in.Stat()
	if err != nil {
		return err
	}
	if !fi.Mode().IsRegular() {
		return errSpecial
	}
	dir := filepath.Dir(to)
	if !j.swept[dir] {
		j.swept[dir] = true
		sweep(dir)
	}
	out, err := newPart(dir)
	if err != nil {
		return err
	}
	base := j.now.Bytes
	defer func() {
		out.Close()
		if err != nil {
			_ = os.Remove(out.Name())
			j.now.Bytes = base
		}
	}()
	j.now.Name = filepath.Base(src)
	j.report()
	if err := copyData(j.ctx, out, in, fi.Size(), func(n int64) { j.now.Bytes += n; j.report() }); err != nil {
		return err
	}
	copyAttrs(out, in)
	if err := Unmark(out); err != nil {
		return err
	}
	_ = out.Chmod(fi.Mode() & fs.ModePerm)
	_ = os.Chtimes(out.Name(), time.Time{}, fi.ModTime())
	if j.durable {
		if now, err := in.Stat(); err != nil || !unchanged(fi, now) {
			return errChanged
		}
	}
	if j.durable || over || (fi.Size() >= settleFrom && j.loose(dir)) {
		if err := j.settle(out); err != nil {
			return err
		}
	}
	if err := j.ctx.Err(); err != nil {
		return err
	}
	if over {
		err = os.Rename(out.Name(), to)
	} else {
		err = renameNew(out.Name(), to)
	}
	if err != nil {
		return err
	}
	if j.durable {
		made, err := out.Stat()
		if err != nil {
			return err
		}
		j.land(to)
		if err := settleDir(dir); err != nil {
			return err
		}
		j.copied = append(j.copied, copiedItem{src, fi, to, made})
	}
	j.now.Files++
	j.wrote++
	j.now.Bytes = base + fi.Size()
	j.report()
	return nil
}

func (j *Job) moveAny(src, want string, top bool) error {
	if err := j.ctx.Err(); err != nil {
		return err
	}
	fi, err := os.Lstat(src)
	if err != nil {
		return err
	}
	for {
		to, over, err := j.resolve(src, want, fi)
		if err != nil || to == "" {
			return err
		}
		if over && fi.IsDir() {
			return j.mergeMove(src, to)
		}
		j.now.Name = filepath.Base(src)
		j.report()
		if over {
			err = os.Rename(src, to)
		} else {
			err = j.crossed(src, to)
		}
		if errors.Is(err, unix.EXDEV) {
			return j.moveAcross(src, to, fi, over, top)
		}
		if !over && errors.Is(err, fs.ErrExist) {
			continue
		}
		if err == nil && !over {
			j.made(top, src, to)
		}
		return err
	}
}

func (j *Job) mergeMove(src, to string) error {
	list, err := os.ReadDir(src)
	if err != nil {
		return err
	}
	for _, d := range list {
		p := filepath.Join(src, d.Name())
		if !j.note(p, j.moveAny(p, filepath.Join(to, d.Name()), false)) {
			return errStopped
		}
	}
	err = unix.Rmdir(src)
	if err == unix.ENOTEMPTY || err == unix.EEXIST {
		return nil
	}
	return err
}

func (j *Job) moveAcross(src, to string, fi fs.FileInfo, over, top bool) error {
	j.scan(src)
	failed := len(j.res.Failed)
	j.durable, j.copied = true, nil
	defer func() { j.durable, j.copied = false, nil }()
	var err error
	switch mode := fi.Mode(); {
	case mode.IsDir():
		err = j.copyDir(src, to, fi, over)
	case mode.IsRegular():
		err = j.copyFile(src, to, over)
	case mode&fs.ModeSymlink != 0:
		if err = j.copyLink(src, to, over, fi); err == nil {
			err = settleDir(filepath.Dir(to))
		}
	default:
		err = errSpecial
	}
	if err != nil {
		return err
	}
	if err := j.ctx.Err(); err != nil {
		return err
	}
	if len(j.res.Failed) > failed {
		return errKept
	}
	kept := false
	for _, c := range j.copied {
		if !c.info.IsDir() && (!c.safeToRemove(j.ctx) || os.Remove(c.path) != nil) {
			kept = true
		}
	}
	for _, c := range j.copied {
		if !c.info.IsDir() {
			continue
		}
		if !c.safeToRemove(j.ctx) {
			kept = true
			continue
		}
		if err := unix.Rmdir(c.path); err != nil && err != unix.ENOTEMPTY && err != unix.EEXIST {
			kept = true
		}
	}
	if !over {
		j.made(top && !kept, src, to)
	}
	if kept {
		return errKept
	}
	return nil
}

func Rename(p, name string) (string, error) {
	if !paths.ValidName(name) {
		return "", errName
	}
	to := filepath.Join(filepath.Dir(p), name)
	if to == p {
		return to, nil
	}
	err := renameNew(p, to)
	if errors.Is(err, fs.ErrExist) {
		a, e1 := os.Lstat(p)
		b, e2 := os.Lstat(to)
		if e1 == nil && e2 == nil && os.SameFile(a, b) && strings.EqualFold(filepath.Base(p), name) {
			err = os.Rename(p, to)
		}
	}
	return to, err
}

func Mkdir(dir, name string) (string, error) {
	if !paths.ValidName(name) {
		return "", errName
	}
	p := filepath.Join(dir, name)
	return p, os.Mkdir(p, 0o777)
}
