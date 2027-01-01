package fetch

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/sha512"
	"crypto/tls"
	"encoding/hex"
	"errors"
	"fmt"
	"hash"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	Denied   = "denied"
	Gone     = "gone"
	Status   = "status"
	Changed  = "changed"
	Space    = "space"
	Network  = "network"
	Mismatch = "hash"
	Write    = "write"
	Lost     = "lost"
	Unsafe   = "unsafe"
)

type Trouble struct {
	Code   string
	Detail string
	again  bool
	full   bool
	after  time.Duration
}

func (t *Trouble) Error() string { return t.Code + ": " + t.Detail }

func Fault(code, detail string) error { return fault(code, detail) }
func Passing(detail string) error     { return passing(detail) }
func WriteFault(err error) error      { return writeFault(err) }
func Inode(st os.FileInfo) uint64     { return inode(st) }

func fault(code, detail string) *Trouble { return &Trouble{Code: code, Detail: detail} }
func passing(detail string) *Trouble     { return &Trouble{Code: Network, Detail: detail, again: true} }

type Part struct {
	From int64 `json:"from"`
	To   int64 `json:"to"`
	At   int64 `json:"at"`

	Sealed int64  `json:"sealed,omitempty"`
	Seal   string `json:"seal,omitempty"`
}

type Media struct {
	Quality int      `json:"quality,omitempty"`
	Subs    []string `json:"subs,omitempty"`
	Loose   bool     `json:"loose,omitempty"`
	Sound   string   `json:"sound,omitempty"`
	Box     string   `json:"box,omitempty"`
	Login   string   `json:"login,omitempty"`
}

var (
	Sounds = []string{"", "mp3", "m4a", "opus", "flac", "wav"}
	Boxes  = []string{"", "mp4", "mkv", "webm"}
	Logins = []string{"", "edge", "brave", "firefox", "chrome", "chromium", "vivaldi"}
)

type TorrentFile struct {
	Path string `json:"path"`
	Size int64  `json:"size"`
	Pad  bool   `json:"pad,omitempty"`
	Link bool   `json:"link,omitempty"`
}

type Torrent struct {
	Key        int64         `json:"key"`
	Files      []TorrentFile `json:"files,omitempty"`
	Want       []bool        `json:"want,omitempty"`
	V1         string        `json:"v1,omitempty"`
	V2         string        `json:"v2,omitempty"`
	Comment    string        `json:"comment,omitempty"`
	Creator    string        `json:"creator,omitempty"`
	Created    int64         `json:"created,omitempty"`
	Private    bool          `json:"private,omitempty"`
	Pieces     int           `json:"pieces,omitempty"`
	Piece      int64         `json:"piece,omitempty"`
	Sequential bool          `json:"sequential,omitempty"`
	Pick       bool          `json:"pick,omitempty"`
	Got        int64         `json:"got,omitempty"`
	Uploaded   int64         `json:"uploaded,omitempty"`
	Seeded     int64         `json:"seeded,omitempty"`
	Finished   bool          `json:"finished,omitempty"`
	Begun      bool          `json:"begun,omitempty"`
}

var language = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]{0,34}$`)

func (m *Media) Valid() bool {
	if m == nil {
		return true
	}
	for _, s := range m.Subs {
		if !language.MatchString(s) {
			return false
		}
	}
	return slices.Contains(Sounds, m.Sound) && slices.Contains(Boxes, m.Box) && slices.Contains(Logins, m.Login) && len(m.Subs) <= 40 && m.Quality >= -1 && m.Quality <= 20000
}

type Visit struct {
	Page   string `json:"page,omitempty"`
	Agent  string `json:"agent,omitempty"`
	Cookie string `json:"cookie,omitempty"`
	Shared string `json:"shared,omitempty"`
	More   string `json:"more,omitempty"`
}

func (v Visit) Valid() bool {
	for _, s := range []string{v.Page, v.Agent, v.Cookie} {
		if len(s) > 64<<10 || strings.ContainsFunc(s, control) {
			return false
		}
	}
	if _, ok := readShared(v.Shared); !ok {
		return false
	}
	return validHeaders(v.More) && (v.Page == "" || ValidLink(v.Page))
}

func SameSite(a, b string) bool {
	x, errX := url.Parse(a)
	y, errY := url.Parse(b)
	return errX == nil && errY == nil && x.Scheme == y.Scheme && strings.EqualFold(x.Host, y.Host)
}

type Donkey struct {
	Hash string `json:"hash"`
	Got  int64  `json:"got"`
}

type File struct {
	SortRoot string   `json:"sortRoot,omitempty"`
	Source   string   `json:"source,omitempty"`
	Proxy    string   `json:"-"`
	URL      string   `json:"url"`
	Dir      string   `json:"dir"`
	Wanted   string   `json:"wanted,omitempty"`
	Name     string   `json:"name"`
	Temp     string   `json:"temp,omitempty"`
	Inode    uint64   `json:"inode,omitempty"`
	Size     int64    `json:"size"`
	Ranged   bool     `json:"ranged,omitempty"`
	ETag     string   `json:"etag,omitempty"`
	Modified string   `json:"modified,omitempty"`
	Hash     string   `json:"hash,omitempty"`
	Visit    Visit    `json:"visit,omitzero"`
	Media    *Media   `json:"media,omitempty"`
	Missed   []string `json:"missed,omitempty"`
	Torrent  *Torrent `json:"torrent,omitempty"`
	Donkey   *Donkey  `json:"donkey,omitempty"`
	Parts    []Part   `json:"parts,omitempty"`
	Made     []Made   `json:"made,omitempty"`
}

type Made struct {
	Name     string `json:"name"`
	Inode    uint64 `json:"inode"`
	Modified int64  `json:"modified"`
	Size     int64  `json:"size"`
	Whole    bool   `json:"whole,omitempty"`
}

func Mark(dir, name string) Made {
	m := Made{Name: name}
	if st, err := os.Lstat(filepath.Join(dir, name)); err == nil && st.Mode().IsRegular() {
		m.Inode, m.Modified, m.Size = inode(st), st.ModTime().UnixNano(), st.Size()
	}
	return m
}

func (m Made) Same(st os.FileInfo) bool {
	return m.Inode != 0 && st.Mode().IsRegular() && inode(st) == m.Inode && st.ModTime().UnixNano() == m.Modified && st.Size() == m.Size
}

func (f File) Got() int64 {
	if f.Torrent != nil {
		return f.Torrent.Got
	}
	if f.Donkey != nil {
		return f.Donkey.Got
	}
	var n int64
	for _, p := range f.Parts {
		n += p.At - p.From
	}
	return n
}

type Tuning struct {
	Parts     int
	SmallPart int64
	Stall     time.Duration
	Backoff   time.Duration
	Tries     int
}

func (t Tuning) filled() Tuning {
	if t.Parts < 1 {
		t.Parts = 8
	}
	if t.SmallPart <= 0 {
		t.SmallPart = 4 << 20
	}
	if t.Stall <= 0 {
		t.Stall = 45 * time.Second
	}
	if t.Backoff <= 0 {
		t.Backoff = time.Second
	}
	if t.Tries <= 0 {
		t.Tries = 6
	}
	return t
}

type Task struct {
	mu     sync.Mutex
	f      File
	out    *os.File
	client *http.Client
	bucket *Bucket
	tune   Tuning
	moved  func()
	busy   map[int]*meter
	alive  int
	gained bool
	hold   time.Time
}

func NewTask(f File, client *http.Client, bucket *Bucket, tune Tuning, changed func()) *Task {
	f.Parts = append([]Part(nil), f.Parts...)
	return &Task{f: f, client: client, bucket: bucket, tune: tune.filled(), moved: changed}
}

func (t *Task) File() File {
	t.mu.Lock()
	defer t.mu.Unlock()
	f := t.f
	f.Parts = append([]Part(nil), t.f.Parts...)
	return f
}

func (t *Task) Durable() File {
	f := t.File()
	t.mu.Lock()
	out := t.out
	t.mu.Unlock()
	if out == nil {
		return f
	}
	if out.Sync() != nil || stamp(out, f.Parts) != nil {
		return File{}
	}
	return f
}

const sealed = 4 << 10

func sealOf(out *os.File, p Part, at int64) (string, error) {
	from := max(p.From, at-sealed)
	raw := make([]byte, at-from)
	if _, err := out.ReadAt(raw, from); err != nil {
		return "", err
	}
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:]), nil
}

func stamp(out *os.File, parts []Part) error {
	for i, p := range parts {
		if p.At <= p.From {
			continue
		}
		seal, err := sealOf(out, p, p.At)
		if err != nil {
			return err
		}
		parts[i].Sealed, parts[i].Seal = p.At, seal
	}
	return nil
}

func intact(out *os.File, parts []Part) bool {
	for _, p := range parts {
		if p.At <= p.From {
			continue
		}
		if p.Sealed <= p.From || p.Sealed > p.At {
			return false
		}
		if seal, err := sealOf(out, p, p.Sealed); err != nil || seal != p.Seal {
			return false
		}
	}
	return true
}

func inode(st os.FileInfo) uint64 {
	if s, ok := st.Sys().(*syscall.Stat_t); ok {
		return s.Ino
	}
	return 0
}

func (f File) owns(out *os.File, st os.FileInfo) bool {
	if !st.Mode().IsRegular() {
		return false
	}
	if f.Got() > 0 {
		return intact(out, f.Parts)
	}
	return f.Inode != 0 && f.Inode == inode(st)
}

func (f File) Drop() {
	if f.Temp == "" {
		return
	}
	path := filepath.Join(f.Dir, f.Temp)
	out, err := os.OpenFile(path, os.O_RDONLY|syscall.O_NOFOLLOW|syscall.O_NONBLOCK, 0)
	if err != nil {
		return
	}
	defer out.Close()
	st, err := out.Stat()
	if err != nil || !f.owns(out, st) {
		return
	}
	if there, err := os.Lstat(path); err == nil && os.SameFile(there, st) {
		os.Remove(path)
	}
}

func NewClient() *http.Client { return ProxyClient("") }
func ProxyClient(proxy string) *http.Client {
	tr := newLanes(proxy)
	return &http.Client{Transport: tr, CheckRedirect: func(r *http.Request, via []*http.Request) error {
		if len(via) >= 10 {
			return errors.New("too many redirects")
		}
		if !webScheme(r.URL) || via[len(via)-1].URL.Scheme == "https" && r.URL.Scheme != "https" {
			return errUnsafe
		}
		keepHeadersHome(r, via[0])
		scopeCookies(r, via[0])
		tellReferer(r, via[0].Header.Get("Referer"))
		return nil
	}}
}

var errUnsafe = errors.New("redirect to an unsafe address")

func webScheme(u *url.URL) bool { return (u.Scheme == "http" || u.Scheme == "https") && u.Host != "" }

func ValidLink(link string) bool {
	u, err := url.Parse(link)
	return err == nil && len(link) <= 8192 && webScheme(u)
}

func (t *Task) ask(ctx context.Context, from, to int64, resume bool) (*http.Response, error) {
	f := t.File()
	link := f.URL
	if f.Source != "" {
		link = f.Source
	}
	if FTP(link) {
		return ftpResponse(ctx, link, f.Proxy, from, to)
	}
	if t.tune.Parts > 1 {
		ctx = apart(ctx)
	}
	r, err := http.NewRequestWithContext(ctx, http.MethodGet, link, nil)
	if err != nil {
		return nil, fault(Status, "bad address")
	}
	r.Header.Set("User-Agent", "sell-get/1")
	if f.Visit.Agent != "" {
		r.Header.Set("User-Agent", f.Visit.Agent)
	}
	tellReferer(r, f.Visit.Page)
	r = withCookies(r, f.Visit)
	r = withHeaders(r, f.Visit.More)
	r.Header.Set("Accept-Encoding", "identity")
	if from >= 0 {
		span := fmt.Sprintf("bytes=%d-", from)
		if to > 0 {
			span += strconv.FormatInt(to-1, 10)
		}
		r.Header.Set("Range", span)
	}
	if resume {
		if strong(f.ETag) {
			r.Header.Set("If-Range", f.ETag)
		} else if f.Modified != "" {
			r.Header.Set("If-Range", f.Modified)
		}
	}
	res, err := t.client.Do(r)
	if err != nil {
		var u *url.Error
		if errors.As(err, &u) {
			err = u.Err
		}
		var cert *tls.CertificateVerificationError
		if errors.Is(err, errUnsafe) || errors.As(err, &cert) {
			return nil, fault(Unsafe, err.Error())
		}
		return nil, passing(err.Error())
	}
	return res, nil
}

func retryAfter(said string, now time.Time) time.Duration {
	var d time.Duration
	if n, err := strconv.Atoi(said); err == nil {
		d = time.Duration(min(n, 3600)) * time.Second
	} else if at, err := http.ParseTime(said); err == nil {
		d = at.Sub(now)
	}
	return min(max(d, 0), time.Hour)
}

func judge(res *http.Response) *Trouble {
	switch c := res.StatusCode; {
	case c == 200 || c == 206:
		return nil
	case c == 401 || c == 403 || c == 407:
		return fault(Denied, res.Status)
	case c == 404 || c == 410:
		return fault(Gone, res.Status)
	case c == 408 || c == 425 || c == 429 || c >= 500:
		p := passing(res.Status)
		p.full = true
		p.after = retryAfter(res.Header.Get("Retry-After"), time.Now())
		return p
	default:
		return fault(Status, res.Status)
	}
}

var spanOf = regexp.MustCompile(`^bytes (\d+)-(\d+)/(\d+|\*)$`)

func contentRange(res *http.Response) (from, total int64, ok bool) {
	m := spanOf.FindStringSubmatch(strings.TrimSpace(res.Header.Get("Content-Range")))
	if m == nil {
		return 0, 0, false
	}
	from, err := strconv.ParseInt(m[1], 10, 64)
	total = -1
	if err == nil && m[3] != "*" {
		total, err = strconv.ParseInt(m[3], 10, 64)
	}
	return from, total, err == nil
}

func (t *Task) Run(ctx context.Context) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	first, err := t.begin(ctx)
	if err != nil {
		return err
	}
	defer func() {
		t.mu.Lock()
		out := t.out
		t.out = nil
		if out != nil {
			_ = stamp(out, t.f.Parts)
		}
		t.mu.Unlock()
		if out != nil {
			out.Close()
		}
	}()
	n := t.lines()
	errs := make(chan error, n)
	t.mu.Lock()
	t.busy, t.alive = map[int]*meter{}, n
	t.gained = false
	t.mu.Unlock()
	for w := range n {
		var res *http.Response
		if w == 0 {
			res = first
		}
		i := t.take(res != nil)
		go func() {
			err := t.work(ctx, i, res)
			if err != nil {
				cancel()
			}
			errs <- err
		}()
	}
	var worst error
	for range n {
		if err := <-errs; err != nil && (worst == nil || errors.Is(worst, context.Canceled)) {
			worst = err
		}
	}
	if worst != nil {
		return worst
	}
	return t.finish(ctx)
}

func (t *Task) lines() int {
	f := t.File()
	if !f.Ranged || !proven(f) || FTP(f.URL) {
		return 1
	}
	return t.tune.Parts
}

func (t *Task) work(ctx context.Context, i int, res *http.Response) error {
	turned := 0
	for i >= 0 {
		err := t.part(ctx, i, res)
		res = nil
		t.mu.Lock()
		delete(t.busy, i)
		if err != nil {
			leave := t.alive > 1 && ctx.Err() == nil && refused(err)
			if leave {
				t.alive--
			}
			early := !leave && t.gained && turned < 3 && denied(err)
			if early {
				t.start(i, false)
				t.busy[i].waits = true
			}
			t.mu.Unlock()
			if early && sleep(ctx, t.tune.Backoff<<turned) == nil {
				turned++
				continue
			}
			if leave {
				return nil
			}
			return err
		}
		turned = 0
		if i = t.next(); i < 0 {
			t.alive--
		}
		t.mu.Unlock()
	}
	return nil
}

func denied(err error) bool {
	var tr *Trouble
	return errors.As(err, &tr) && tr.Code == Denied
}

func refused(err error) bool {
	var tr *Trouble
	return errors.As(err, &tr) && slices.Contains([]string{Denied, Gone, Status, Network}, tr.Code)
}

func (t *Task) take(first bool) int {
	t.mu.Lock()
	defer t.mu.Unlock()
	if first {
		t.start(0, false)
		return 0
	}
	i := t.next()
	if i < 0 {
		t.alive--
	}
	return i
}

func (t *Task) start(i int, split bool) {
	now := time.Now()
	t.busy[i] = &meter{began: now, mark: now, split: split}
}

func (t *Task) waits(i int, on bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if m := t.busy[i]; m != nil {
		m.waits, m.rate, m.bytes, m.mark = on, 0, 0, time.Now()
	}
}

func (t *Task) next() int {
	widest, room := -1, 2*max(t.tune.SmallPart/8, piece)-1
	for i, p := range t.f.Parts {
		if t.busy[i] == nil && (p.To < 0 || p.At < p.To) {
			t.start(i, false)
			return i
		}
		if t.busy[i] != nil && p.To-p.At > room {
			widest, room = i, p.To-p.At
		}
	}
	if widest < 0 {
		return -1
	}
	p := t.f.Parts[widest]
	half := p.At + (p.To-p.At)/2
	t.f.Parts = append(t.f.Parts, Part{From: half, To: p.To, At: half})
	t.f.Parts[widest].To = half
	t.start(len(t.f.Parts)-1, true)
	return len(t.f.Parts) - 1
}

func (t *Task) end(i int) int64 {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.f.Parts[i].To
}

func (t *Task) begin(ctx context.Context) (*http.Response, error) {
	f := t.File()
	if f.Temp != "" && f.Ranged && f.Got() > 0 {
		out, err := os.OpenFile(filepath.Join(f.Dir, f.Temp), os.O_RDWR|syscall.O_NOFOLLOW, 0)
		if err != nil {
			return nil, fault(Lost, err.Error())
		}
		st, err := out.Stat()
		var reach int64
		for _, p := range f.Parts {
			if p.At > p.From {
				reach = max(reach, p.At)
			}
		}
		if err != nil || !st.Mode().IsRegular() || st.Size() < reach {
			out.Close()
			return nil, fault(Lost, "the unfinished file is shorter than it was")
		}
		if !intact(out, f.Parts) {
			out.Close()
			return nil, fault(Lost, "the unfinished file is not the one this was written to")
		}
		t.mu.Lock()
		t.out = out
		t.mu.Unlock()
		return nil, nil
	}
	f.Drop()
	var res *http.Response
	err := t.persist(ctx, func() (bool, error) {
		var err error
		if res, err = t.ask(ctx, 0, 0, false); err != nil {
			return false, err
		}
		if res.StatusCode == http.StatusRequestedRangeNotSatisfiable {
			res.Body.Close()
			if res, err = t.ask(ctx, -1, 0, false); err != nil {
				return false, err
			}
		}
		if bad := judge(res); bad != nil {
			res.Body.Close()
			return false, bad
		}
		return false, nil
	})
	if err != nil {
		return nil, err
	}
	size, ranged := res.ContentLength, false
	if res.StatusCode == 206 {
		from, total, ok := contentRange(res)
		if !ok || from != 0 {
			res.Body.Close()
			return nil, fault(Status, "the server sent a piece that was not asked for")
		}
		size, ranged = total, total >= 0
	}
	name := CleanName(f.Wanted)
	if name == "" {
		name = NameFor(res.Header.Get("Content-Disposition"), res.Request.URL.String())
	}
	if f.SortRoot != "" {
		f.Dir = filepath.Join(f.SortRoot, Category(name))
		if err := os.Mkdir(f.Dir, 0755); err != nil && !errors.Is(err, fs.ErrExist) {
			res.Body.Close()
			return nil, writeFault(err)
		}
		st, err := os.Lstat(f.Dir)
		if err != nil || !st.IsDir() {
			res.Body.Close()
			return nil, fault(Write, "invalid category directory")
		}
	}
	if err := roomFor(f.Dir, size); err != nil {
		res.Body.Close()
		return nil, err
	}
	out, err := reserve(f.Dir, name+".sellpart")
	if err != nil {
		res.Body.Close()
		return nil, writeFault(err)
	}
	var own uint64
	if st, err := out.Stat(); err == nil {
		own = inode(st)
	}
	t.mu.Lock()
	t.out = out
	t.f.Dir = f.Dir
	t.f.Inode = own
	t.f.Name, t.f.Temp, t.f.Size, t.f.Ranged = name, filepath.Base(out.Name()), size, ranged
	t.f.ETag, t.f.Modified = res.Header.Get("ETag"), res.Header.Get("Last-Modified")
	t.f.Parts = split(size, ranged && proven(t.f) && !FTP(t.f.URL), t.tune)
	t.mu.Unlock()
	t.moved()
	return res, nil
}

func split(size int64, ranged bool, tune Tuning) []Part {
	if size < 0 {
		return []Part{{To: -1}}
	}
	n := int64(1)
	if ranged {
		n = max(1, min(int64(tune.Parts), size/tune.SmallPart))
	}
	parts := make([]Part, n)
	for i := range n {
		from := size / n * i
		to := size / n * (i + 1)
		if i == n-1 {
			to = size
		}
		parts[i] = Part{From: from, To: to, At: from}
	}
	return parts
}

func roomFor(dir string, size int64) error {
	var s syscall.Statfs_t
	if size > 0 && syscall.Statfs(dir, &s) == nil && uint64(size) > s.Bavail*uint64(s.Bsize) {
		return fault(Space, dir)
	}
	return nil
}

func writeFault(err error) error {
	if errors.Is(err, syscall.ENOSPC) || errors.Is(err, syscall.EDQUOT) {
		return fault(Space, err.Error())
	}
	return fault(Write, err.Error())
}

func (t *Task) persist(ctx context.Context, try func() (progress bool, err error)) error {
	fails := 0
	for {
		progress, err := try()
		if err == nil {
			return nil
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		var tr *Trouble
		if !errors.As(err, &tr) || !tr.again {
			return err
		}
		if progress {
			fails = 0
		}
		if tr.after > 0 {
			t.mu.Lock()
			if until := time.Now().Add(tr.after); until.After(t.hold) {
				t.hold = until
			}
			t.mu.Unlock()
		}
		if fails++; fails >= t.tune.Tries || tr.full && (fails > 1 || tr.after > 0) && t.helped() {
			return err
		}
		if err := sleep(ctx, max(tr.after, t.tune.Backoff<<min(fails-1, 5))); err != nil {
			return err
		}
	}
}

func (t *Task) heldBack(ctx context.Context, i int) error {
	for {
		t.mu.Lock()
		left := time.Until(t.hold)
		t.mu.Unlock()
		if left <= 0 {
			return nil
		}
		t.waits(i, true)
		if err := sleep(ctx, left); err != nil {
			return err
		}
	}
}

func (t *Task) helped() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.alive > 1
}

func (t *Task) part(ctx context.Context, i int, res *http.Response) error {
	return t.persist(ctx, func() (moved bool, err error) {
		if res == nil {
			if err := t.heldBack(ctx, i); err != nil {
				return false, err
			}
		}
		t.waits(i, false)
		defer func() {
			if err != nil {
				t.waits(i, true)
			}
		}()
		t.mu.Lock()
		p, ranged := t.f.Parts[i], t.f.Ranged
		t.mu.Unlock()
		if p.To >= 0 && p.At >= p.To {
			if res != nil {
				res.Body.Close()
			}
			return false, nil
		}
		if res != nil {
			body := res
			res = nil
			return t.drain(ctx, i, body, 0)
		}
		if !ranged {
			t.mu.Lock()
			t.f.Parts[i].At = p.From
			t.mu.Unlock()
			return t.again(ctx, i)
		}
		return t.resume(ctx, i, p)
	})
}

func (t *Task) again(ctx context.Context, i int) (bool, error) {
	res, err := t.ask(ctx, -1, 0, false)
	if err != nil {
		return false, err
	}
	if bad := judge(res); bad != nil {
		res.Body.Close()
		return false, bad
	}
	f := t.File()
	if res.StatusCode != 200 || f.Size >= 0 && res.ContentLength != f.Size || !sameFile(f, res) {
		res.Body.Close()
		return false, fault(Changed, "")
	}
	if err := t.out.Truncate(0); err != nil {
		res.Body.Close()
		return false, writeFault(err)
	}
	_, err = t.drain(ctx, i, res, 0)
	return false, err
}

const (
	overlap = 64 << 10
	piece   = 64 << 10
)

func (t *Task) resume(ctx context.Context, i int, p Part) (bool, error) {
	f := t.File()
	back := int64(0)
	if !proven(f) {
		back = min(overlap, p.At-p.From)
	}
	res, err := t.ask(ctx, p.At-back, p.To, true)
	if err != nil {
		return false, err
	}
	bad := judge(res)
	if res.StatusCode == http.StatusRequestedRangeNotSatisfiable {
		bad = fault(Changed, res.Status)
	}
	if bad == nil {
		from, total, ok := contentRange(res)
		if res.StatusCode != 206 || !ok || from != p.At-back || total != f.Size || !sameFile(f, res) {
			bad = fault(Changed, "")
		}
	}
	if bad != nil {
		res.Body.Close()
		return false, bad
	}
	return t.drain(ctx, i, res, back)
}

func strong(tag string) bool { return tag != "" && !strings.HasPrefix(tag, "W/") }

func proven(f File) bool { return strong(f.ETag) || f.Modified != "" }

func sameFile(f File, res *http.Response) bool {
	tag, when := res.Header.Get("ETag"), res.Header.Get("Last-Modified")
	if strong(f.ETag) {
		return tag == f.ETag
	}
	if f.ETag != "" && tag != f.ETag && (tag != "" || f.Modified == "") {
		return false
	}
	return f.Modified == "" || when == f.Modified || when == "" && res.StatusCode == http.StatusPartialContent
}

func (t *Task) drain(ctx context.Context, i int, res *http.Response, back int64) (bool, error) {
	defer res.Body.Close()
	var stalled bool
	var gate sync.Mutex
	watch := time.AfterFunc(t.tune.Stall, func() {
		gate.Lock()
		stalled = true
		gate.Unlock()
		res.Body.Close()
	})
	defer watch.Stop()
	stop := context.AfterFunc(ctx, func() { res.Body.Close() })
	defer stop()

	t.mu.Lock()
	p := t.f.Parts[i]
	t.mu.Unlock()
	at := p.At - back
	buf, old := make([]byte, piece), make([]byte, piece)
	progress := false
	for {
		p.To = t.end(i)
		if p.To >= 0 && at >= p.To {
			break
		}
		want := len(buf)
		if back > 0 {
			want = int(min(int64(want), p.At-at))
		} else if p.To >= 0 {
			want = int(min(int64(want), p.To-at))
		}
		n, err := res.Body.Read(buf[:want])
		if n > 0 {
			watch.Reset(t.tune.Stall)
			if back > 0 {
				if _, err := t.out.ReadAt(old[:n], at); err != nil || !bytes.Equal(old[:n], buf[:n]) {
					return progress, fault(Changed, "the bytes already here differ")
				}
				at += int64(n)
				back -= int64(n)
			} else {
				watch.Stop()
				if err := t.bucket.Wait(ctx, n); err != nil {
					return progress, err
				}
				watch.Reset(t.tune.Stall)
				if _, err := t.out.WriteAt(buf[:n], at); err != nil {
					return progress, writeFault(err)
				}
				at += int64(n)
				progress = true
				t.mu.Lock()
				t.f.Parts[i].At = at
				t.gained = true
				if m := t.busy[i]; m != nil {
					m.add(n, time.Now())
				}
				t.mu.Unlock()
			}
		}
		if err == nil {
			continue
		}
		if ctx.Err() != nil {
			return progress, ctx.Err()
		}
		gate.Lock()
		quiet := stalled
		gate.Unlock()
		if quiet {
			return progress, passing("the server went quiet")
		}
		if errors.Is(err, io.EOF) && p.To < 0 {
			t.mu.Lock()
			t.f.Parts[i].To, t.f.Size = at, at
			t.mu.Unlock()
			return progress, nil
		}
		if p.To >= 0 && at >= p.To {
			break
		}
		return progress, passing(err.Error())
	}
	return progress, nil
}

func hasher(want string) hash.Hash {
	switch len(want) {
	case sha256.Size * 2:
		return sha256.New()
	case sha512.Size * 2:
		return sha512.New()
	}
	return nil
}

func ValidHash(want string) bool {
	_, err := hex.DecodeString(want)
	return err == nil && hasher(want) != nil
}

func (t *Task) finish(ctx context.Context) error {
	f := t.File()
	if err := t.out.Sync(); err != nil {
		return writeFault(err)
	}
	if st, err := t.out.Stat(); err != nil || st.Size() != f.Size || f.Got() != f.Size {
		return fault(Lost, "the file is not complete")
	}
	if h := hasher(f.Hash); h != nil {
		buf := make([]byte, 1<<20)
		for at := int64(0); at < f.Size; {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			n, err := t.out.ReadAt(buf, at)
			h.Write(buf[:n])
			at += int64(n)
			if err != nil && at < f.Size {
				return fault(Write, err.Error())
			}
		}
		if !strings.EqualFold(hex.EncodeToString(h.Sum(nil)), f.Hash) {
			return fault(Mismatch, "")
		}
	}
	there, err := os.Lstat(filepath.Join(f.Dir, f.Temp))
	if err != nil {
		return fault(Lost, err.Error())
	}
	if own, err := t.out.Stat(); err != nil || !os.SameFile(there, own) {
		return fault(Lost, "the unfinished file was replaced")
	}
	name, err := place(filepath.Join(f.Dir, f.Temp), f.Dir, f.Name)
	if errors.Is(err, fs.ErrNotExist) {
		return fault(Lost, err.Error())
	}
	if err != nil {
		return writeFault(err)
	}
	t.mu.Lock()
	t.f.Name, t.f.Temp, t.f.Inode, t.f.Parts = name, "", 0, nil
	t.f.Made = append(t.f.Made, Mark(f.Dir, name))
	t.mu.Unlock()
	return nil
}
