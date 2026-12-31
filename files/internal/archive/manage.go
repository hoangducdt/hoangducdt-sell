package archive

import (
	"archive/tar"
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"golang.org/x/sys/unix"

	"sell-files/internal/ops"
	"sell-files/internal/paths"
)

type Entry struct {
	Path      string `json:"path"`
	Dir       bool   `json:"dir"`
	Size      int64  `json:"size"`
	Packed    int64  `json:"packed"`
	Encrypted bool   `json:"encrypted"`
	Modified  string `json:"modified,omitempty"`
	Mode      string `json:"mode,omitempty"`
}

type CreateOpts struct {
	Level        int
	EncryptNames bool
	SplitMB      int
}

type Book struct {
	Path     string
	Password string
	Report   func(ops.Progress)
	Reserve  int64
}

const (
	ErrExists  = Error("exists")
	usualLevel = 5
	mostListed = 200000
	mostShown  = 1 << 20
)

var tarNames = regexp.MustCompile(`(?i)\.(tar(\.(gz|xz|zst|bz2|lz4|lzma|lz))?|tgz|tbz2?|txz|tzst|tlz|cpio)$`)
var tarKinds = map[string]string{".tgz": ".tar.gz", ".txz": ".tar.xz", ".tzst": ".tar.zst", ".tbz": ".tar.bz2", ".tbz2": ".tar.bz2"}
var percent = regexp.MustCompile(`(\d{1,3})%`)

func safeEntryPath(p string) bool {
	if p == "" || strings.HasPrefix(p, "/") || strings.ContainsAny(p, "\x00\n\r") {
		return false
	}
	if clean := path.Clean(p); clean == "." || clean == ".." {
		return false
	}
	for seg := range strings.SplitSeq(p, "/") {
		if seg == ".." {
			return false
		}
	}
	return true
}

func chosen(name string, entries []string) bool {
	for _, e := range entries {
		if e = strings.TrimSuffix(e, "/"); name == e || strings.HasPrefix(name, e+"/") {
			return true
		}
	}
	return false
}

func tarKind(name string) string {
	low := strings.ToLower(name)
	for short, whole := range tarKinds {
		if strings.HasSuffix(low, short) {
			return whole
		}
	}
	for ext := range formats {
		if strings.HasPrefix(ext, ".tar") && strings.HasSuffix(low, ext) {
			return ext
		}
	}
	return ""
}

func (b *Book) tarred() bool { return tarNames.MatchString(b.Path) }

func (b *Book) lone() (string, bool) {
	if b.tarred() {
		return "", false
	}
	return Single(filepath.Base(b.Path))
}

func (b *Book) check(entries ...string) error {
	if !filepath.IsAbs(b.Path) {
		return unix.EINVAL
	}
	if !typeable(b.Password) {
		return ErrPassword
	}
	for _, e := range entries {
		if !safeEntryPath(e) {
			return ErrOutside
		}
	}
	return nil
}

func (b *Book) open() (*os.File, error) {
	in, err := os.OpenFile(b.Path, os.O_RDONLY|unix.O_NONBLOCK, 0)
	if err != nil {
		return nil, err
	}
	if fi, err := in.Stat(); err != nil || !fi.Mode().IsRegular() {
		in.Close()
		return nil, ErrFormat
	}
	return in, nil
}

func (b *Book) task() *Task {
	t := &Task{Report: b.Report, Reserve: b.Reserve}
	if t.Reserve == 0 {
		t.Reserve = Reserve
	}
	return t
}

func seven(ctx context.Context, binds []string, password string, asks int, out io.Writer, argv ...string) error {
	run, stop := context.WithCancel(ctx)
	defer stop()
	c, err := boxed(run, binds, append([]string{"7z"}, argv...)...)
	if err != nil {
		return err
	}
	said := &notes{stop: stop, most: 1 << 30}
	c.Stdin = strings.NewReader(strings.Repeat(password+"\n", asks))
	c.Stdout, c.Stderr = io.MultiWriter(out, said), said
	err = c.Run()
	if e := ctx.Err(); e != nil {
		return e
	}
	return said.verdict(err != nil)
}

func (b *Book) seen() []string { return []string{"--ro-bind", filepath.Dir(b.Path), "/in"} }
func (b *Book) inside() string { return "/in/" + filepath.Base(b.Path) }

func (b *Book) walk(ctx context.Context, each func(name string, h *tar.Header, r io.Reader) (bool, error)) error {
	in, err := b.open()
	if err != nil {
		return err
	}
	defer in.Close()
	run, stop := context.WithCancel(ctx)
	defer stop()
	c, err := boxed(run, nil, "bsdtar", "-c", "--format", "pax", "-f", "-", "@-")
	if err != nil {
		return err
	}
	said := &notes{stop: stop}
	c.Stdin, c.Stderr = in, said
	out, err := c.StdoutPipe()
	if err != nil {
		return err
	}
	if err := c.Start(); err != nil {
		return ErrTool
	}
	tr, enough := tar.NewReader(out), false
	var bad error
	for !enough && bad == nil {
		h, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			bad = ErrBroken
			break
		}
		name, err := clean(h.Name)
		if err != nil || !safeEntryPath(name) {
			continue
		}
		if enough, bad = each(name, h, tr); errors.Is(bad, io.ErrUnexpectedEOF) {
			bad = ErrBroken
		}
	}
	if enough || bad != nil {
		stop()
	} else {
		_, _ = io.Copy(io.Discard, out)
	}
	waitErr := c.Wait()
	if err := ctx.Err(); err != nil {
		return err
	}
	if enough || bad != nil {
		return bad
	}
	return said.verdict(waitErr != nil)
}

func parseSlt(raw []byte) []Entry {
	var out []Entry
	var cur *Entry
	flush := func() {
		if cur != nil && safeEntryPath(cur.Path) {
			out = append(out, *cur)
		}
		cur = nil
	}
	for line := range strings.SplitSeq(string(raw), "\n") {
		k, v, ok := strings.Cut(strings.TrimSuffix(line, "\r"), " = ")
		if !ok {
			if line == "" {
				flush()
			}
			continue
		}
		if k == "Path" {
			flush()
			cur = &Entry{Path: v}
			continue
		}
		if cur == nil {
			continue
		}
		switch k {
		case "Size":
			cur.Size, _ = strconv.ParseInt(v, 10, 64)
		case "Packed Size":
			cur.Packed, _ = strconv.ParseInt(v, 10, 64)
		case "Folder":
			cur.Dir = v == "+"
		case "Attributes":
			cur.Dir = cur.Dir || strings.HasPrefix(v, "D")
			if _, mode, ok := strings.Cut(v, " "); ok && len(mode) == 10 {
				cur.Mode = mode
			}
		case "Encrypted":
			cur.Encrypted = v == "+"
		case "Modified":
			cur.Modified = v[:min(len(v), 16)]

		}
	}
	flush()
	return out
}

func (b *Book) List(ctx context.Context) ([]Entry, error) {
	if err := b.check(); err != nil {
		return nil, err
	}
	in, err := b.open()
	if err != nil {
		return nil, err
	}
	in.Close()
	if base, ok := b.lone(); ok {
		fi, err := os.Stat(b.Path)
		if err != nil {
			return nil, err
		}
		return []Entry{{Path: base, Packed: fi.Size()}}, nil
	}
	if b.tarred() {
		var out []Entry
		err := b.walk(ctx, func(name string, h *tar.Header, _ io.Reader) (bool, error) {
			out = append(out, Entry{Path: name, Dir: h.Typeflag == tar.TypeDir, Size: h.Size, Modified: h.ModTime.Local().Format("2006-01-02 15:04"), Mode: h.FileInfo().Mode().String()})
			return len(out) >= mostListed, nil
		})
		return out, err
	}
	var raw bytes.Buffer
	if err := seven(ctx, b.seen(), b.Password, 1, &raw, "l", "-slt", "-ba", "--", b.inside()); err != nil {
		return nil, err
	}
	return parseSlt(raw.Bytes()), nil
}

const mostNoted = 16 << 10

func parseNote(raw []byte) string {
	head, _, _ := strings.Cut("\n"+strings.ReplaceAll(string(raw), "\r\n", "\n"), "\x00")
	_, note, ok := strings.Cut(head, "\nComment = ")
	if !ok {
		return ""
	}
	if end := strings.LastIndex(note, "\n----------"); end >= 0 {
		note = note[:end]
	}
	note = strings.TrimSpace(note)
	if inner, ok := strings.CutPrefix(note, "{\n"); ok {
		note = strings.TrimSuffix(inner, "\n}")
	}
	return strings.ToValidUTF8(note[:min(len(note), mostNoted)], "")
}

func (b *Book) Note(ctx context.Context) string {
	if _, ok := b.lone(); ok || b.tarred() || b.check() != nil || strings.EqualFold(filepath.Ext(b.Path), ".iso") {
		return ""
	}
	var raw bytes.Buffer
	if err := seven(ctx, b.seen(), b.Password, 1, &raw, "l", "-slt", "-x!*", "--", b.inside()); err != nil {
		return ""
	}
	return parseNote(raw.Bytes())
}

type brim struct {
	bytes.Buffer
	most int64
	full func()
}

func (w *brim) Write(p []byte) (int, error) {
	if left := w.most - int64(w.Len()); left < int64(len(p)) {
		w.Buffer.Write(p[:max(0, left)])
		w.full()
		return len(p), nil
	}
	return w.Buffer.Write(p)
}

func (b *Book) Preview(ctx context.Context, entry string, most int64) ([]byte, error) {
	if err := b.check(entry); err != nil {
		return nil, err
	}
	if most <= 0 || most > mostShown {
		most = 256 << 10
	}
	if b.tarred() {
		var data []byte
		found := false
		err := b.walk(ctx, func(name string, h *tar.Header, r io.Reader) (bool, error) {
			if name != entry || h.Typeflag != tar.TypeReg {
				return false, nil
			}
			var err error
			found = true
			data, err = io.ReadAll(io.LimitReader(r, most))
			return true, err
		})
		if err == nil && !found {
			err = fs.ErrNotExist
		}
		return data, err
	}
	run, stop := context.WithCancel(ctx)
	defer stop()
	w := &brim{most: most, full: stop}
	var err error
	if _, ok := b.lone(); ok {
		err = b.bare(run, w)
	} else {
		err = seven(run, b.seen(), b.Password, 1, w, "x", "-so", "-y", "-spd", "-bsp0", "-i!"+entry, "--", b.inside())
	}
	if ctx.Err() == nil && int64(w.Len()) == most {
		err = nil
	}
	return w.Bytes(), err
}

func (b *Book) bare(ctx context.Context, w io.Writer) error {
	in, err := b.open()
	if err != nil {
		return err
	}
	defer in.Close()
	if err := signed(in, b.Path); err != nil {
		return err
	}
	c, err := boxed(ctx, nil, "bsdcat")
	if err != nil {
		return err
	}
	c.Stdin, c.Stdout = in, w
	if err := c.Run(); err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return ErrBroken
	}
	return nil
}

func (b *Book) Test(ctx context.Context) error {
	if err := b.check(); err != nil {
		return err
	}
	if _, ok := b.lone(); ok {
		return b.bare(ctx, io.Discard)
	}
	if b.tarred() {
		return b.walk(ctx, func(_ string, _ *tar.Header, r io.Reader) (bool, error) {
			_, err := io.Copy(io.Discard, r)
			return false, err
		})
	}
	return seven(ctx, b.seen(), b.Password, 1, io.Discard, "t", "-y", "-bso0", "-bsp0", "--", b.inside())
}

func freeExtractPath(dst string) string {
	dir := filepath.Dir(dst)
	base, ext := paths.SplitExt(filepath.Base(dst))
	for i := 2; ; i++ {
		cand := filepath.Join(dir, base+" ("+strconv.Itoa(i)+")"+ext)
		if _, err := os.Lstat(cand); os.IsNotExist(err) {
			return cand
		}
	}
}

func (b *Book) fetch(ctx context.Context, t *Task, lock *os.File, entries []string) error {
	in, err := b.open()
	if err != nil {
		return err
	}
	defer in.Close()
	if base, ok := b.lone(); ok {
		out, err := os.OpenFile(filepath.Join(lock.Name(), base), os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o666)
		if err != nil {
			return err
		}
		defer out.Close()
		return b.bare(ctx, (&unpack{Task: t, ctx: ctx, lock: lock}).meter(out, in))
	}
	root, err := os.OpenRoot(lock.Name())
	if err != nil {
		return err
	}
	defer root.Close()
	if !same(root, lock) {
		return ErrOutside
	}
	u := &unpack{Task: t, ctx: ctx, root: root, lock: lock, from: b.Path}
	if b.tarred() {
		u.want = func(name string) bool { return chosen(name, entries) }
		err = u.stream(in, "")
	} else {
		argv := []string{"7z", "x", "-y", "-spd", "-bso0", "-bsp0", "-o/out"}
		for _, e := range entries {
			argv = append(argv, "-i!"+strings.TrimSuffix(e, "/"))
		}
		err = u.sevenInto(append(b.seen(), "--bind-fd", "3", "/out"), []*os.File{lock}, b.Password, append(argv, "--", b.inside())...)
	}
	if err == nil && len(t.res.Failed) > 0 {
		return Error(t.res.Failed[0].Code)
	}
	return err
}

func (b *Book) Unwrap(ctx context.Context, entries []string, dir string) ([]string, error) {
	if err := b.check(entries...); err != nil {
		return nil, err
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	old, _ := os.ReadDir(dir)
	for _, d := range old {
		if fi, err := d.Info(); err == nil && d.IsDir() && strings.HasPrefix(d.Name(), "open-") && time.Since(fi.ModTime()) > 24*time.Hour {
			_ = os.RemoveAll(filepath.Join(dir, d.Name()))
		}
	}
	at, err := os.MkdirTemp(dir, "open-")
	if err != nil {
		return nil, err
	}
	if err := b.Extract(ctx, entries, at, "refuse"); err != nil {
		_ = os.RemoveAll(at)
		return nil, err
	}
	out := make([]string, 0, len(entries))
	for _, e := range entries {
		out = append(out, filepath.Join(at, e))
	}
	return out, nil
}

type move struct {
	from, to string
	dir      bool
}

func plan(stage, dir, conflict string) ([]move, error) {
	var out []move
	err := filepath.WalkDir(stage, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(stage, p)
		if err != nil || rel == "." {
			return err
		}
		to := filepath.Join(dir, rel)
		fi, err := os.Lstat(to)
		if err != nil && !os.IsNotExist(err) {
			return err
		}
		if err == nil && (fi.IsDir() != d.IsDir() || !d.IsDir() && conflict == "refuse") {
			return ErrExists
		}
		out = append(out, move{p, to, d.IsDir()})
		return nil
	})
	return out, err
}

func (b *Book) Extract(ctx context.Context, entries []string, dir, conflict string) error {
	if err := b.check(entries...); err != nil {
		return err
	}
	if conflict == "" {
		conflict = "refuse"
	}
	if !filepath.IsAbs(dir) || len(entries) == 0 || conflict != "refuse" && conflict != "skip" && conflict != "overwrite" && conflict != "rename" {
		return unix.EINVAL
	}
	lock, err := ops.NewPartDir(dir)
	if err != nil {
		return err
	}
	defer lock.Close()
	defer os.RemoveAll(lock.Name())
	if err := b.fetch(ctx, b.task(), lock, entries); err != nil {
		return err
	}
	moves, err := plan(lock.Name(), dir, conflict)
	if err != nil {
		return err
	}
	if len(moves) == 0 {
		return fs.ErrNotExist
	}
	for _, m := range moves {
		if m.dir {
			if err := os.MkdirAll(m.to, 0o777); err != nil {
				return err
			}
			continue
		}
		if err := deliver(m, conflict); err != nil {
			return err
		}
	}
	return nil
}

func deliver(m move, conflict string) error {
	if conflict == "overwrite" {
		return os.Rename(m.from, m.to)
	}
	to := m.to
	for {
		err := unix.Renameat2(unix.AT_FDCWD, m.from, unix.AT_FDCWD, to, unix.RENAME_NOREPLACE)
		switch {
		case !errors.Is(err, unix.EEXIST):
			return err
		case conflict == "skip":
			return nil
		case conflict == "refuse":
			return ErrExists
		}
		to = freeExtractPath(m.to)
	}
}

func (b *Book) edit(ctx context.Context, change func(work string) error) error {
	real, err := filepath.EvalSymlinks(b.Path)
	if err != nil {
		return err
	}
	in, err := b.open()
	if err != nil {
		return err
	}
	defer in.Close()
	was, err := in.Stat()
	if err != nil {
		return err
	}
	lock, err := ops.NewPartDir(filepath.Dir(real))
	if err != nil {
		return err
	}
	defer lock.Close()
	defer os.RemoveAll(lock.Name())
	free, err := room(lock, Reserve)
	if err != nil {
		return err
	}
	if free-Reserve < was.Size() {
		return unix.ENOSPC
	}
	work := filepath.Join(lock.Name(), filepath.Base(b.Path))
	out, err := os.OpenFile(work, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, in)
	if e := out.Close(); err == nil {
		err = e
	}
	if err != nil {
		return err
	}
	if err := change(work); err != nil {
		return err
	}
	made, err := os.OpenFile(work, os.O_RDWR, 0)
	if err != nil {
		return err
	}
	defer made.Close()
	if err := made.Chmod(was.Mode().Perm()); err != nil {
		return err
	}
	if err := ops.Settle(made); err != nil {
		return err
	}
	if now, err := os.Stat(real); err != nil || !os.SameFile(now, was) || !now.ModTime().Equal(was.ModTime()) || now.Size() != was.Size() {
		return Error("changed")
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	return os.Rename(work, real)
}

func (b *Book) sevenEdit(ctx context.Context, binds []string, argv ...string) error {
	low := strings.ToLower(b.Path)
	if !strings.HasSuffix(low, ".zip") && !strings.HasSuffix(low, ".7z") {
		return ErrFormat
	}
	return b.edit(ctx, func(work string) error {
		binds = append([]string{"--bind", filepath.Dir(work), "/out"}, binds...)
		return seven(ctx, binds, b.Password, 3, io.Discard, argv...)
	})
}

func (b *Book) tarEdit(ctx context.Context, alter func(name string, h *tar.Header) bool, more []string, into string) error {
	ext := tarKind(b.Path)
	if ext == "" {
		return ErrFormat
	}
	return b.edit(ctx, func(work string) error {
		t := b.task()
		t.lead = func(w *tar.Writer) error {
			return b.walk(ctx, func(name string, h *tar.Header, r io.Reader) (bool, error) {
				if alter != nil && !alter(name, h) {
					return false, nil
				}
				h.Format = tar.FormatPAX
				for k := range h.PAXRecords {
					if strings.HasPrefix(k, "GNU.sparse.") {
						delete(h.PAXRecords, k)
					}
				}
				if err := w.WriteHeader(h); err != nil {
					return false, err
				}
				_, err := io.Copy(w, r)
				return false, err
			})
		}
		t.into = into
		if err := t.create(ctx, more, filepath.Dir(work), "new", ext, ""); err != nil {
			return err
		}
		if len(t.res.Failed) > 0 {
			return Error(t.res.Failed[0].Code)
		}
		return os.Rename(t.res.Made[0].To, work)
	})
}

func (b *Book) taken(ctx context.Context, names ...string) error {
	have, err := b.List(ctx)
	if err != nil {
		return err
	}
	for _, e := range have {
		if chosen(e.Path, names) {
			return ErrExists
		}
	}
	return nil
}

func (b *Book) Add(ctx context.Context, src []string, into, conflict string) error {
	if into != "" {
		if err := b.check(into); err != nil {
			return err
		}
	}
	names := make([]string, 0, len(src))
	binds := []string{}
	argv := []string{"a", "-y", "-spd", "-snl", "-bso0", "-bsp0"}
	if b.Password != "" {
		argv = append(argv, "-p")
	}
	argv = append(argv, "--", "/out/"+filepath.Base(b.Path))
	used := map[string]bool{}
	for _, s := range src {
		name := path.Join(into, filepath.Base(s))
		if !filepath.IsAbs(s) || used[name] {
			return unix.EINVAL
		}
		used[name] = true
		names = append(names, name)
		binds = append(binds, "--ro-bind", s, "/tmp/"+name)
		if into == "" {
			argv = append(argv, "./"+name)
		}
	}
	if into != "" {
		top, _, _ := strings.Cut(path.Clean(into), "/")
		argv = append(argv, "./"+top)
	}
	if err := b.check(names...); err != nil {
		return err
	}
	if len(src) == 0 {
		return unix.EINVAL
	}
	if conflict != "overwrite" {
		if err := b.taken(ctx, names...); err != nil {
			return err
		}
	}
	if !b.tarred() {
		return b.sevenEdit(ctx, binds, argv...)
	}
	fresh := map[string]bool{}
	for i, s := range src {
		err := filepath.WalkDir(s, func(p string, d fs.DirEntry, err error) error {
			if err == nil && !d.IsDir() {
				rel, _ := filepath.Rel(s, p)
				fresh[path.Join(names[i], rel)] = true
			}
			return err
		})
		if err != nil {
			return err
		}
	}
	return b.tarEdit(ctx, func(name string, _ *tar.Header) bool { return !fresh[name] }, src, into)
}

func (b *Book) Delete(ctx context.Context, entries []string) error {
	if err := b.check(entries...); err != nil {
		return err
	}
	if len(entries) == 0 {
		return unix.EINVAL
	}
	if b.tarred() {
		return b.tarEdit(ctx, func(name string, _ *tar.Header) bool { return !chosen(name, entries) }, nil, "")
	}
	argv := []string{"d", "-y", "-spd", "-bso0", "-bsp0"}
	for _, e := range entries {
		argv = append(argv, "-i!"+strings.TrimSuffix(e, "/"))
	}
	return b.sevenEdit(ctx, nil, append(argv, "--", "/out/"+filepath.Base(b.Path))...)
}

const mostNote = 0xFFFF

func (b *Book) SetNote(ctx context.Context, note string) error {
	if err := b.check(); err != nil {
		return err
	}
	if !strings.HasSuffix(strings.ToLower(b.Path), ".zip") {
		return ErrFormat
	}
	if len(note) > mostNote {
		return unix.EINVAL
	}
	return b.edit(ctx, func(work string) error { return writeNote(work, note) })
}

func writeNote(path, note string) error {
	f, err := os.OpenFile(path, os.O_RDWR, 0)
	if err != nil {
		return err
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		return err
	}
	tail := min(st.Size(), 22+mostNote)
	buf := make([]byte, tail)
	if _, err := f.ReadAt(buf, st.Size()-tail); err != nil {
		return err
	}
	for i := len(buf) - 22; i >= 0; i-- {
		if string(buf[i:i+4]) != "PK\x05\x06" || int(binary.LittleEndian.Uint16(buf[i+20:])) != len(buf)-i-22 {
			continue
		}
		at := st.Size() - tail + int64(i) + 20
		if err := f.Truncate(at); err != nil {
			return err
		}
		out := binary.LittleEndian.AppendUint16(nil, uint16(len(note)))
		if _, err := f.WriteAt(append(out, note...), at); err != nil {
			return err
		}
		return f.Sync()
	}
	return ErrFormat
}

func (b *Book) Rename(ctx context.Context, from, to string) error {
	from, to = strings.TrimSuffix(from, "/"), strings.TrimSuffix(to, "/")
	if err := b.check(from, to); err != nil {
		return err
	}
	if from == to {
		return nil
	}
	if strings.HasPrefix(to, from+"/") {
		return ErrOutside
	}
	if err := b.taken(ctx, to); err != nil {
		return err
	}
	renamed := func(name string) string {
		if chosen(name, []string{from}) {
			return to + name[len(from):]
		}
		return name
	}
	if b.tarred() {
		return b.tarEdit(ctx, func(name string, h *tar.Header) bool {
			h.Name = renamed(name)
			if h.Typeflag == tar.TypeDir {
				h.Name += "/"
			}
			if old, err := clean(h.Linkname); err == nil && h.Typeflag == tar.TypeLink {
				h.Linkname = renamed(old)
			}
			return true
		}, nil, "")
	}
	have, err := b.List(ctx)
	if err != nil {
		return err
	}
	argv := []string{"rn", "-y", "-spd", "-bso0", "-bsp0", "--", "/out/" + filepath.Base(b.Path)}
	whole := false
	for _, e := range have {
		whole = whole || strings.TrimSuffix(e.Path, "/") == from
	}
	for _, e := range have {
		if !whole && chosen(e.Path, []string{from}) {
			argv = append(argv, e.Path, renamed(e.Path))
		}
	}
	if whole {
		argv = append(argv, from, to)
	}
	return b.sevenEdit(ctx, nil, argv...)
}

type gauge struct{ t *Task }

func (g gauge) Write(p []byte) (int, error) {
	if m := percent.FindAllSubmatch(p, -1); m != nil {
		n, _ := strconv.ParseInt(string(m[len(m)-1][1]), 10, 64)
		g.t.now.Bytes = g.t.now.AllBytes / 100 * min(n, 100)
		g.t.report()
	}
	return len(p), nil
}

func (t *Task) CreateWithOpts(ctx context.Context, src []string, dir, name, ext, password string, opts CreateOpts) ops.Result {
	t.level = min(max(opts.Level, 0), 9)
	t.levelled = t.level != usualLevel
	if ext != ".7z" && (ext != ".zip" || opts.SplitMB <= 0) || ext == ".7z" && password == "" && opts.SplitMB <= 0 && !t.levelled {
		return t.Create(ctx, src, dir, name, ext, password)
	}
	if err := t.sevenCreate(ctx, src, dir, name, ext, password, opts); err != nil {
		if ctx.Err() != nil {
			err = ctx.Err()
		}
		t.fail(filepath.Join(dir, name+ext), err)
	}
	return t.res
}

func (t *Task) sevenCreate(ctx context.Context, src []string, dir, name, ext, password string, opts CreateOpts) error {
	if !typeable(password) {
		return ErrPassword
	}
	if !paths.ValidName(name+ext) || len(src) == 0 {
		return unix.EINVAL
	}
	if t.Reserve == 0 {
		t.Reserve = Reserve
	}
	lock, err := ops.NewPartDir(dir)
	if err != nil {
		return err
	}
	defer lock.Close()
	defer os.RemoveAll(lock.Name())
	argv := []string{"a", "-y", "-spd", "-snl", "-bso0", "-bsp1", "-mx=" + strconv.Itoa(t.level)}
	asks := 0
	if password != "" {
		argv, asks = append(argv, "-p"), 2
		if ext == ".7z" && opts.EncryptNames {
			argv = append(argv, "-mhe=on")
		}
		if ext == ".zip" {
			argv = append(argv, "-mem=AES256")
		}
	}
	if opts.SplitMB > 0 {
		argv = append(argv, "-v"+strconv.Itoa(opts.SplitMB)+"m")
	}
	argv = append(argv, "--", "/out/pack"+ext)
	binds := []string{"--bind", lock.Name(), "/out"}
	used := map[string]bool{}
	for _, s := range src {
		t.measure(ctx, s)
		as := fresh(used, filepath.Base(s))
		binds = append(binds, "--ro-bind", s, "/tmp/"+as)
		argv = append(argv, "./"+as)
	}
	run, stop := context.WithCancel(ctx)
	defer stop()
	full := make(chan error, 1)
	go func() { full <- guard(run, stop, lock, t.Reserve) }()
	err = seven(run, binds, password, asks, gauge{t}, argv...)
	stop()
	if e := <-full; e != nil {
		return e
	}
	if err != nil {
		return err
	}
	made, err := os.ReadDir(lock.Name())
	if err != nil {
		return err
	}
	if len(made) == 0 {
		return ErrEmpty
	}
	for _, m := range made {
		if err := os.Chmod(filepath.Join(lock.Name(), m.Name()), 0o666&^umask()); err != nil {
			return err
		}
	}
	if err := ops.SettleAll(lock); err != nil {
		return err
	}
	to, err := placeAll(lock.Name(), made, dir, name, ext)
	if err != nil {
		return err
	}
	t.now.Files = t.now.AllFiles
	t.res.Made = append(t.res.Made, ops.Pair{From: src[0], To: to})
	return nil
}

func placeAll(from string, made []fs.DirEntry, dir, name, ext string) (string, error) {
	for i := 1; ; i++ {
		whole := name + ext
		if i > 1 {
			whole = name + " (" + strconv.Itoa(i) + ")" + ext
		}
		var put []string
		first, clash := "", false
		for _, m := range made {
			to := filepath.Join(dir, whole+strings.TrimPrefix(m.Name(), "pack"+ext))
			err := unix.Renameat2(unix.AT_FDCWD, filepath.Join(from, m.Name()), unix.AT_FDCWD, to, unix.RENAME_NOREPLACE)
			if err != nil {
				for j, p := range put {
					_ = os.Rename(p, filepath.Join(from, made[j].Name()))
				}
				if clash = errors.Is(err, unix.EEXIST); clash {
					break
				}
				return "", err
			}
			if first == "" {
				first = to
			}
			put = append(put, to)
		}
		if !clash {
			return first, nil
		}
	}
}

func guard(ctx context.Context, stop func(), lock *os.File, reserve int64) error {
	tick := time.NewTicker(sevenTick)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-tick.C:
			if err := space(lock, reserve); err != nil {
				stop()
				return err
			}
		}
	}
}

func ErrCode(err error) string {
	if errors.Is(err, context.Canceled) {
		return "cancelled"
	}
	return Code(err)
}
