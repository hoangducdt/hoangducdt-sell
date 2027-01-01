package ops

import (
	"bytes"
	"context"
	"errors"
	"io"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"sell-files/internal/paths"

	"golang.org/x/sys/unix"
)

type Clash struct {
	From, To   string
	Dir        bool
	CanReplace bool
	Old, New   fs.FileInfo
}

type Choice struct {
	Do  string
	All bool
}

const (
	Skip    = "skip"
	Replace = "replace"
	Newer   = "newer"
	Both    = "both"
	Stop    = "stop"
)

type Progress struct {
	Bytes, AllBytes int64
	Files, AllFiles int64
	Name            string
	Flushing        bool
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
	Short  func(ctx context.Context, need, free int64) bool
	Check  bool
	Names  map[string]string

	ctx     context.Context
	quit    context.CancelFunc
	mu      sync.Mutex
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
	touched map[string]bool
	root    string
	hands   int
	crew    *crew
	alone   bool
	halted  atomic.Bool
	closing []folder
	loose   func(dir string) bool
	settle  func(*os.File) error
	apart   func(src, dir string) bool
	counted bool
	free    func(dir string) int64
}

const settleFrom = 1 << 20

const sameTime = 2 * time.Second

type folder struct {
	src, to string
	info    fs.FileInfo
	over    bool
}

type copiedItem struct {
	path string
	info fs.FileInfo
	to   string
	made fs.FileInfo
}

func (j *Job) begin(ctx context.Context) {
	j.ctx, j.quit = context.WithCancel(ctx)
	j.swept, j.touched = map[string]bool{}, map[string]bool{}
	if j.free == nil {
		j.free = freeIn
	}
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
	if j.apart == nil {
		j.apart = otherDisk
	}
}

func (j *Job) Copy(ctx context.Context, src []string, dir string) Result {
	j.begin(ctx)
	defer j.quit()
	disk, unread := os.Open(dir)
	if unread == nil {
		defer disk.Close()
	}
	j.hire(src, dir)
	defer j.dismiss()
	for _, s := range src {
		j.count(s, 1)
	}
	j.counted = true
	if !j.roomy(src, dir) {
		j.res.Cancelled = true
		return j.res
	}
	for _, s := range src {
		if !j.each(s, dir, func(to string) error { return j.copyAny(s, to, true) }) {
			break
		}
	}
	_ = j.finish()
	j.inOrder(src)
	if !j.res.Cancelled && unread == nil {
		j.tell(func(p *Progress) { p.Flushing = true })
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
	defer j.quit()
	far := map[string]bool{}
	for _, s := range src {
		if !sameFile(filepath.Dir(s), dir) && j.apart(s, dir) {
			far[s] = true
			j.count(s, 1)
		}
	}
	if !j.roomy(slices.Collect(maps.Keys(far)), dir) {
		j.res.Cancelled = true
		return j.res
	}
	for _, s := range src {
		if sameFile(filepath.Dir(s), dir) {
			continue
		}
		j.counted = far[s]
		if !j.each(s, dir, func(to string) error { return j.moveAny(s, to, true) }) {
			break
		}
	}
	return j.res
}

func (j *Job) each(src, dir string, do func(to string) error) bool {
	j.root = src
	err := inside(src, dir)
	if err == nil {
		name := filepath.Base(src)
		if n, ok := j.Names[src]; ok {
			name = n
		}
		err = do(filepath.Join(dir, name))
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
	if stops(err) {
		if j.halted.Swap(true) {
			return false
		}
	}
	j.res.Failed = append(j.res.Failed, Failure{src, Code(err)})
	return !stops(err)
}

func (j *Job) wrote(root string) {
	if !j.touched[root] {
		j.touched[root] = true
		j.fresh = append(j.fresh, root)
	}
}

func (j *Job) inOrder(src []string) {
	at := make(map[string]int, len(src))
	for i, s := range src {
		at[s] = i
	}
	slices.SortStableFunc(j.res.Made, func(a, b Pair) int { return at[a.From] - at[b.From] })
	slices.SortStableFunc(j.fresh, func(a, b string) int { return at[a] - at[b] })
}

func otherDisk(src, dir string) bool {
	var a, b unix.Stat_t
	return unix.Lstat(src, &a) == nil && unix.Stat(dir, &b) == nil && a.Dev != b.Dev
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

func (j *Job) count(p string, sign int64) {
	var bytes, files int64
	_ = filepath.WalkDir(p, func(_ string, d fs.DirEntry, err error) error {
		if j.ctx.Err() != nil {
			return filepath.SkipAll
		}
		if err != nil {
			return nil
		}
		if d.Type().IsRegular() {
			if fi, err := d.Info(); err == nil {
				bytes += fi.Size()
			}
		}
		if !d.IsDir() {
			files++
		}
		return nil
	})
	j.mu.Lock()
	defer j.mu.Unlock()
	j.now.AllBytes += sign * bytes
	j.now.AllFiles += sign * files
}

func (j *Job) tell(change func(*Progress)) {
	j.mu.Lock()
	defer j.mu.Unlock()
	change(&j.now)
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
	c := Clash{From: src, To: to, Dir: fi.IsDir() && old.IsDir(), CanReplace: fi.IsDir() == old.IsDir(), Old: old, New: fi}
	pick := Choice{Do: Skip}
	if j.always != nil && (c.CanReplace || (j.always.Do != Replace && j.always.Do != Newer)) {
		pick = *j.always
	} else if j.Ask != nil {
		pick = j.Ask(j.ctx, c)
		if pick.All {
			kept := pick
			j.always = &kept
		}
	}
	if err := j.ctx.Err(); err != nil {
		return "", false, err
	}
	if pick.Do == Newer && c.CanReplace {
		pick.Do = Skip
		if c.Dir || fi.ModTime().Sub(old.ModTime()) > sameTime {
			pick.Do = Replace
		}
	}
	switch pick.Do {
	case Replace, Newer:
		if !c.CanReplace {
			return "", false, errType
		}
		return to, true, nil
	case Both:
		return FreeName(to), false, nil
	case Stop:
		j.quit()
		return "", false, context.Canceled
	}
	j.res.Skipped++
	if j.counted {
		j.count(src, -1)
	}
	return "", false, nil
}

func (j *Job) made(top bool, from, to string) {
	if top {
		j.res.Made = append(j.res.Made, Pair{from, to})
	}
}

func (j *Job) copyAny(src, want string, top bool) error {
	if j.halted.Load() {
		return errStopped
	}
	if err := j.ctx.Err(); err != nil {
		return err
	}
	fi, err := os.Lstat(src)
	if err != nil {
		return err
	}
	if j.underway(want) {
		_ = j.drain()
	}
	for {
		to, over, err := j.resolve(src, want, fi)
		if err != nil || to == "" {
			return err
		}
		if fi.Mode().IsRegular() && fi.Size() < settleFrom && !over && to == want && j.hand(src, to, top) {
			return nil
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
		j.wrote(j.root)
	}
	defer func() { j.closing = append(j.closing, folder{src, to, fi, over}) }()
	for _, d := range list {
		p := filepath.Join(src, d.Name())
		if !j.note(p, j.copyAny(p, filepath.Join(to, d.Name()), false)) {
			return errStopped
		}
	}
	return nil
}

func (j *Job) closeFolder(f folder, whole bool) error {
	if !f.over {
		defer func() {
			_ = os.Chmod(f.to, f.info.Mode()&(fs.ModePerm|fs.ModeSticky))
			_ = os.Chtimes(f.to, time.Time{}, f.info.ModTime())
		}()
	}
	if !j.durable || !whole {
		return nil
	}
	if err := settleDir(f.to); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	if err := settleDir(filepath.Dir(f.to)); err != nil {
		return err
	}
	j.copied = append(j.copied, copiedItem{path: f.src, info: f.info, to: f.to})
	return nil
}

func (j *Job) finish() error {
	first := j.drain()
	whole := j.ctx.Err() == nil && !j.halted.Load()
	for _, f := range j.closing {
		if err := j.closeFolder(f, whole); err != nil && first == nil {
			first = err
		}
	}
	j.closing = nil
	return first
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
	j.tell(func(p *Progress) { p.Files++ })
	j.wrote(j.root)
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

func (j *Job) copyFile(src, to string, over bool) error {
	j.tidy(filepath.Dir(to))
	c, err := j.carry(src, to, over)
	if err != nil {
		return err
	}
	j.landedFile(c, j.root)
	return nil
}

func (j *Job) tidy(dir string) {
	if !j.swept[dir] {
		j.swept[dir] = true
		sweep(dir)
	}
}

func (j *Job) reread(src string, out *os.File, was fs.FileInfo) error {
	now, err := out.Stat()
	if err != nil {
		return err
	}
	_ = unix.Fadvise(int(out.Fd()), 0, 0, unix.FADV_DONTNEED)
	if sameBytes(j.ctx, src, out.Name(), was, now) {
		return nil
	}
	if err := j.ctx.Err(); err != nil {
		return err
	}
	return errDiffers
}

func (j *Job) roomy(src []string, dir string) bool {
	if j.Short == nil || len(src) == 0 || (sharesBlocks(dir) && !slices.ContainsFunc(src, func(s string) bool { return otherDisk(s, dir) })) {
		return true
	}
	free := j.free(dir)
	return free < 0 || j.now.AllBytes <= free || j.Short(j.ctx, j.now.AllBytes, free)
}

func freeIn(dir string) int64 {
	var sf unix.Statfs_t
	if unix.Statfs(dir, &sf) != nil || sf.Blocks == 0 {
		return -1
	}
	return int64(sf.Bavail) * sf.Bsize
}

func sharesBlocks(dir string) bool {
	var sf unix.Statfs_t
	return unix.Statfs(dir, &sf) == nil && (sf.Type == unix.BTRFS_SUPER_MAGIC || sf.Type == unix.XFS_SUPER_MAGIC)
}

func (j *Job) landedFile(c copiedItem, root string) {
	if j.durable {
		j.copied = append(j.copied, c)
	}
	j.wrote(root)
}

func (j *Job) carry(src, to string, over bool) (c copiedItem, err error) {
	in, err := os.OpenFile(src, os.O_RDONLY|unix.O_NOFOLLOW|unix.O_NONBLOCK, 0)
	if err != nil {
		return c, err
	}
	defer in.Close()
	fi, err := in.Stat()
	if err != nil {
		return c, err
	}
	if !fi.Mode().IsRegular() {
		return c, errSpecial
	}
	dir := filepath.Dir(to)
	out, err := newPart(dir)
	if err != nil {
		return c, err
	}
	var mine int64
	defer func() {
		out.Close()
		if err != nil {
			_ = os.Remove(out.Name())
			j.tell(func(p *Progress) { p.Bytes -= mine })
		}
	}()
	j.tell(func(p *Progress) { p.Name = filepath.Base(src) })
	if err := copyData(j.ctx, out, in, fi.Size(), func(n int64) {
		mine += n
		j.tell(func(p *Progress) { p.Bytes += n })
	}); err != nil {
		return c, err
	}
	copyAttrs(out, in)
	if err := Unmark(out); err != nil {
		return c, err
	}
	_ = out.Chmod(fi.Mode() & fs.ModePerm)
	_ = os.Chtimes(out.Name(), time.Time{}, fi.ModTime())
	if j.durable {
		if now, err := in.Stat(); err != nil || !unchanged(fi, now) {
			return c, errChanged
		}
	}
	if j.durable || over || j.Check || (fi.Size() >= settleFrom && j.loose(dir)) {
		if err := j.settle(out); err != nil {
			return c, err
		}
	}
	if j.Check {
		if err := j.reread(src, out, fi); err != nil {
			return c, err
		}
	}
	if err := j.ctx.Err(); err != nil {
		return c, err
	}
	if over {
		err = os.Rename(out.Name(), to)
	} else {
		err = renameNew(out.Name(), to)
	}
	if err != nil {
		return c, err
	}
	if j.durable {
		made, err := out.Stat()
		if err != nil {
			return c, err
		}
		j.land(to)
		if err := settleDir(dir); err != nil {
			return c, err
		}
		c = copiedItem{src, fi, to, made}
	}
	j.tell(func(p *Progress) {
		p.Files++
		p.Bytes += fi.Size() - mine
	})
	return c, nil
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
		j.tell(func(p *Progress) { p.Name = filepath.Base(src) })
		if err := j.ctx.Err(); err != nil {
			return err
		}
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
	if !j.counted {
		j.count(src, 1)
		j.counted = true
		defer func() { j.counted = false }()
	}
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
	if e := j.finish(); err == nil {
		err = e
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
