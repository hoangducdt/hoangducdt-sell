package vault

import (
	"bufio"
	"bytes"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"iter"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"

	"sell-clip/internal/keyring"
)

const (
	DefaultItems = 750
	DefaultItem  = 256 << 20
	DefaultBytes = 1 << 30
	bigItem      = 1 << 20
	goneFor      = time.Hour
	partFor      = time.Hour
	live         = ".clip"
	gone         = ".gone"
	partPrefix   = ".part-"
	stateName    = "vault.json"
)

var (
	ErrTooBig   = errors.New("the entry is too big")
	ErrNotFound = errors.New("no such entry")
	ErrTaken    = errors.New("the number is taken")
	ErrEmpty    = errors.New("nothing to keep")
)

type Keyring interface {
	Get() (string, error)
	Set(string) error
	Delete() error
}

type Limits struct {
	Items     int
	ItemBytes int64
	Bytes     int64
}

type Vault struct {
	Dir    string
	Keys   Keyring
	Limits Limits
	Now    func() time.Time

	secret []byte
}

type Item struct {
	ID int64 `json:"id,string"`
	Meta
	disk int64
}

type state struct {
	Sealed bool   `json:"sealed"`
	Check  string `json:"check,omitempty"`
}

func Open(dir string, keys Keyring, l Limits) (*Vault, error) {
	if l.Items <= 0 {
		l.Items = DefaultItems
	}
	if l.ItemBytes <= 0 {
		l.ItemBytes = DefaultItem
	}
	if l.Bytes <= 0 {
		l.Bytes = DefaultBytes
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	return &Vault{Dir: dir, Keys: keys, Limits: l, Now: time.Now}, nil
}

func (v *Vault) lock() (func(), error) {
	f, err := os.OpenFile(filepath.Join(v.Dir, ".lock"), os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, err
	}
	for {
		err = syscall.Flock(int(f.Fd()), syscall.LOCK_EX)
		if err != syscall.EINTR {
			break
		}
	}
	if err != nil {
		f.Close()
		return nil, err
	}
	return func() { f.Close() }, nil
}

func (v *Vault) state() (state, error) {
	var s state
	b, err := os.ReadFile(filepath.Join(v.Dir, stateName))
	if errors.Is(err, fs.ErrNotExist) {
		return s, nil
	}
	if err != nil {
		return s, err
	}
	return s, json.Unmarshal(b, &s)
}

func (v *Vault) setState(s state) error {
	b, err := json.Marshal(s)
	if err != nil {
		return err
	}
	f, err := v.part()
	if err != nil {
		return err
	}
	if _, err = f.Write(append(b, '\n')); err != nil {
		drop(f)
		return err
	}
	if err := v.commit(f, filepath.Join(v.Dir, stateName)); err != nil {
		return err
	}
	return v.syncDir()
}

func check(key []byte) string {
	h := hmac.New(sha256.New, key)
	h.Write([]byte("sell-clip key check"))
	return hex.EncodeToString(h.Sum(nil))
}

func (v *Vault) key() ([]byte, error) {
	if v.secret != nil {
		return v.secret, nil
	}
	s, err := v.state()
	if err != nil {
		return nil, err
	}
	text, err := v.Keys.Get()
	if err != nil {
		return nil, err
	}
	k, err := base64.StdEncoding.DecodeString(text)
	if err != nil || len(k) != 32 || !hmac.Equal([]byte(check(k)), []byte(s.Check)) {
		return nil, keyring.ErrLost
	}
	v.secret = k
	return k, nil
}

func (v *Vault) writeKey() ([]byte, error) {
	s, err := v.state()
	if err != nil || !s.Sealed {
		return nil, err
	}
	return v.key()
}

func (v *Vault) part() (*os.File, error) {
	return os.CreateTemp(v.Dir, partPrefix+"*")
}

func drop(f *os.File) {
	f.Close()
	_ = os.Remove(f.Name())
}

func (v *Vault) commit(f *os.File, to string) error {
	if err := f.Sync(); err != nil {
		drop(f)
		return err
	}
	if err := f.Close(); err != nil {
		_ = os.Remove(f.Name())
		return err
	}
	if err := os.Rename(f.Name(), to); err != nil {
		_ = os.Remove(f.Name())
		return err
	}
	return nil
}

func (v *Vault) syncDir() error {
	d, err := os.Open(v.Dir)
	if err != nil {
		return err
	}
	defer d.Close()
	return d.Sync()
}

func (v *Vault) path(id int64, ext string) string {
	return filepath.Join(v.Dir, strconv.FormatInt(id, 10)+ext)
}

func (v *Vault) ids(ext string) ([]int64, error) {
	d, err := os.ReadDir(v.Dir)
	if err != nil {
		return nil, err
	}
	var out []int64
	for _, e := range d {
		if n, ok := strings.CutSuffix(e.Name(), ext); ok {
			if id, err := strconv.ParseInt(n, 10, 64); err == nil && id > 0 && strconv.FormatInt(id, 10) == n {
				out = append(out, id)
			}
		}
	}
	slices.SortFunc(out, func(a, b int64) int { return int(max(-1, min(1, b-a))) })
	return out, nil
}

func (v *Vault) List() (items []Item, damaged int, err error) {
	ids, err := v.ids(live)
	if err != nil {
		return nil, 0, err
	}
	for _, id := range ids {
		it, err := v.item(id)
		switch {
		case err == nil:
			items = append(items, it)
		case errors.Is(err, fs.ErrNotExist):
		case errors.Is(err, ErrDamaged):
			damaged++
		default:
			return nil, 0, err
		}
	}
	return items, damaged, nil
}

func (v *Vault) Newest() (int64, error) {
	ids, err := v.ids(live)
	if err != nil {
		return 0, err
	}
	for _, id := range ids {
		_, err := v.item(id)
		if err == nil || !errors.Is(err, fs.ErrNotExist) && !errors.Is(err, ErrDamaged) {
			return id, err
		}
	}
	return 0, ErrNotFound
}

func (v *Vault) item(id int64) (Item, error) {
	e, err := openEntry(v.path(id, live), v.key)
	if err != nil {
		return Item{}, err
	}
	defer e.Close()
	fi, err := e.f.Stat()
	if err != nil {
		return Item{}, err
	}
	return Item{ID: id, Meta: e.Meta, disk: fi.Size()}, nil
}

type limited struct {
	r    io.Reader
	left int64
}

func (l *limited) Read(p []byte) (int, error) {
	n, err := l.r.Read(p)
	if l.left -= int64(n); l.left < 0 {
		return n, ErrTooBig
	}
	return n, err
}

func (v *Vault) take(body io.Reader, about func(*Meta)) (*os.File, Meta, bool, error) {
	key, err := v.writeKey()
	if err != nil {
		return nil, Meta{}, false, err
	}
	in := bufio.NewReader(&limited{body, v.Limits.ItemBytes})
	if _, err := in.Peek(1); err == io.EOF {
		return nil, Meta{}, false, ErrEmpty
	}
	f, err := v.part()
	if err != nil {
		return nil, Meta{}, false, err
	}
	m, err := writeEntry(f, in, key, func(first []byte, size int64, hash string) Meta {
		m := describe(first, size)
		m.Hash, m.At = hash, v.Now().UnixMilli()
		if about != nil {
			about(&m)
		}
		return m
	})
	if err == nil && m.Mime == "text/plain" && m.Preview == "" && m.Size <= chunkLen {
		err = ErrEmpty
	}
	if err != nil {
		drop(f)
		return nil, Meta{}, false, err
	}
	return f, m, key != nil, nil
}

func (v *Vault) Store(body io.Reader) (int64, error) { return v.put(body, 0) }

func (v *Vault) Replace(id int64, body io.Reader) (int64, error) {
	if _, err := os.Stat(v.path(id, live)); err != nil {
		return 0, ErrNotFound
	}
	return v.put(body, id)
}

func (v *Vault) put(body io.Reader, old int64) (int64, error) {
	f, m, sealed, err := v.take(body, nil)
	if err != nil {
		return 0, err
	}
	unlock, err := v.lock()
	if err != nil {
		drop(f)
		return 0, err
	}
	defer unlock()
	v.sweep()
	items, _, err := v.List()
	if err != nil {
		drop(f)
		return 0, err
	}
	_, hi, err := v.span()
	if err != nil {
		drop(f)
		return 0, err
	}
	id := v.Now().UnixMilli()
	if hi > 0 {
		id = max(id, hi+1)
	}
	was := m
	var same []int64
	for _, it := range items {
		if it.Hash != m.Hash && it.ID != old {
			continue
		}
		same = append(same, it.ID)
		m.Pinned = max(m.Pinned, it.Pinned)
		m.Tags = union(m.Tags, it.Tags)
	}
	s, err := v.state()
	if err != nil {
		drop(f)
		return 0, err
	}
	if s.Sealed != sealed || m.Pinned != was.Pinned || len(m.Tags) != len(was.Tags) {
		name := f.Name()
		f.Close()
		err = v.rewrite(name, v.path(id, live), func(x *Meta) { x.Pinned, x.Tags = m.Pinned, m.Tags })
		_ = os.Remove(name)
	} else {
		err = v.commit(f, v.path(id, live))
	}
	if err != nil {
		return 0, err
	}
	for _, x := range same {
		if err := os.Remove(v.path(x, live)); err != nil {
			return id, err
		}
	}
	made, err := v.item(id)
	if err != nil {
		return id, err
	}
	rest := slices.DeleteFunc(items, func(it Item) bool { return slices.Contains(same, it.ID) })
	return id, v.trim(append([]Item{made}, rest...))
}

func union(a, b []string) []string {
	for _, t := range b {
		if !slices.Contains(a, t) {
			a = append(a, t)
		}
	}
	return a
}

func (v *Vault) rewrite(from, to string, change func(*Meta)) error {
	key, err := v.writeKey()
	if err != nil {
		return err
	}
	e, err := openEntry(from, v.key)
	if err != nil {
		return err
	}
	defer e.Close()
	f, err := v.part()
	if err != nil {
		return err
	}
	r, w := io.Pipe()
	go func() { w.CloseWithError(e.copyTo(w)) }()
	_, err = writeEntry(f, r, key, func([]byte, int64, string) Meta {
		m := e.Meta
		if change != nil {
			change(&m)
		}
		return m
	})
	r.CloseWithError(err)
	if err != nil {
		drop(f)
		return err
	}
	return v.commit(f, to)
}

func (v *Vault) trim(items []Item) error {
	var n int
	var total int64
	for _, it := range items {
		total += it.disk
		if it.Pinned == 0 {
			n++
		}
	}
	remove := func(big bool) error {
		for i := len(items) - 1; i > 0; i-- {
			it := items[i]
			if it.Pinned > 0 || it.ID == 0 || big && it.disk < bigItem {
				continue
			}
			if over := total > v.Limits.Bytes; !over && (big || n <= v.Limits.Items) {
				return nil
			}
			if err := os.Remove(v.path(it.ID, live)); err != nil {
				return err
			}
			items[i].ID = 0
			total -= it.disk
			n--
		}
		return nil
	}
	if err := remove(true); err != nil {
		return err
	}
	return remove(false)
}

func (v *Vault) sweep() {
	d, err := os.ReadDir(v.Dir)
	if err != nil {
		return
	}
	for _, e := range d {
		keep := goneFor
		if strings.HasPrefix(e.Name(), partPrefix) {
			keep = partFor
		} else if !strings.HasSuffix(e.Name(), gone) {
			continue
		}
		if fi, err := e.Info(); err == nil && v.Now().Sub(fi.ModTime()) > keep {
			_ = os.Remove(filepath.Join(v.Dir, e.Name()))
		}
	}
}

func (v *Vault) Get(id int64, w io.Writer) error {
	e, err := openEntry(v.path(id, live), v.key)
	if errors.Is(err, fs.ErrNotExist) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	defer e.Close()
	if err := e.copyTo(io.Discard); err != nil {
		return err
	}
	return e.copyTo(w)
}

func (v *Vault) Delete(id int64, now bool) error {
	unlock, err := v.lock()
	if err != nil {
		return err
	}
	defer unlock()
	v.sweep()
	if now {
		err = os.Remove(v.path(id, live))
	} else if err = shift(v.path(id, live), v.path(id, gone)); err == nil {
		t := v.Now()
		_ = os.Chtimes(v.path(id, gone), t, t)
	}
	if errors.Is(err, fs.ErrNotExist) {
		return ErrNotFound
	}
	return err
}

func (v *Vault) Undelete(id int64) error {
	unlock, err := v.lock()
	if err != nil {
		return err
	}
	defer unlock()
	err = shift(v.path(id, gone), v.path(id, live))
	if errors.Is(err, fs.ErrNotExist) {
		return ErrNotFound
	}
	return err
}

func shift(from, to string) error {
	here, err := os.Lstat(from)
	if err != nil {
		return err
	}
	there, err := os.Lstat(to)
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return os.Rename(from, to)
	case err != nil:
		return err
	case os.SameFile(here, there):
		return os.Remove(from)
	}
	return ErrTaken
}

func (v *Vault) span() (lo, hi int64, err error) {
	for _, ext := range []string{live, gone} {
		list, err := v.ids(ext)
		if err != nil {
			return 0, 0, err
		}
		for _, id := range list {
			if lo == 0 || id < lo {
				lo = id
			}
			hi = max(hi, id)
		}
	}
	return lo, hi, nil
}

func (v *Vault) Mark(id int64, change func(*Meta)) error {
	unlock, err := v.lock()
	if err != nil {
		return err
	}
	defer unlock()
	p := v.path(id, live)
	err = v.rewrite(p, p, change)
	if errors.Is(err, fs.ErrNotExist) {
		return ErrNotFound
	}
	return err
}

func (v *Vault) Forget(body io.Reader) error {
	sum := sha256.New()
	if _, err := io.Copy(sum, body); err != nil {
		return err
	}
	unlock, err := v.lock()
	if err != nil {
		return err
	}
	defer unlock()
	items, _, err := v.List()
	if err != nil {
		return err
	}
	hash := hex.EncodeToString(sum.Sum(nil))
	for _, it := range items {
		if it.Hash == hash {
			return os.Remove(v.path(it.ID, live))
		}
	}
	return ErrNotFound
}

type Incoming struct {
	Body   []byte
	Pinned int64
	Tags   []string
	TooBig bool
}

type Imported struct {
	Added   int `json:"count"`
	TooBig  int `json:"tooBig"`
	Dropped int `json:"dropped"`
}

func (r Imported) Left() int { return r.TooBig + r.Dropped }

func (v *Vault) Import(newestFirst iter.Seq2[Incoming, error]) (r Imported, err error) {
	if err := v.Unlock(); err != nil {
		return r, err
	}
	unlock, err := v.lock()
	if err != nil {
		return r, err
	}
	defer unlock()
	items, _, err := v.List()
	if err != nil {
		return r, err
	}
	lo, _, err := v.span()
	if err != nil {
		return r, err
	}
	next := v.Now().UnixMilli()
	if lo > 0 {
		next = min(next, lo)
	}
	var made []int64
	have := map[string]Item{}
	for _, it := range items {
		have[it.Hash] = it
	}
	for in, err := range newestFirst {
		if err != nil {
			return r, err
		}
		if in.TooBig {
			r.TooBig++
			continue
		}
		h := sha256.Sum256(in.Body)
		hash := hex.EncodeToString(h[:])
		if it, ok := have[hash]; ok {
			tags := union(slices.Clone(it.Tags), in.Tags)
			if in.Pinned <= it.Pinned && len(tags) == len(it.Tags) {
				continue
			}
			it.Pinned, it.Tags = max(it.Pinned, in.Pinned), tags
			p := v.path(it.ID, live)
			if err := v.rewrite(p, p, func(m *Meta) { m.Pinned, m.Tags = it.Pinned, it.Tags }); err != nil {
				return r, err
			}
			have[hash] = it
			continue
		}
		f, m, _, err := v.take(bytes.NewReader(in.Body), func(m *Meta) { m.Pinned, m.Tags = in.Pinned, in.Tags })
		if errors.Is(err, ErrTooBig) {
			r.TooBig++
			continue
		}
		if errors.Is(err, ErrEmpty) {
			continue
		}
		if err != nil {
			return r, err
		}
		next--
		if err := v.commit(f, v.path(next, live)); err != nil {
			return r, err
		}
		have[hash] = Item{ID: next, Meta: m}
		made = append(made, next)
		r.Added++
	}
	if items, _, err = v.List(); err != nil {
		return r, err
	}
	if err := v.trim(items); err != nil {
		return r, err
	}
	for _, id := range made {
		if _, err := os.Lstat(v.path(id, live)); errors.Is(err, os.ErrNotExist) {
			r.Dropped++
		}
	}
	return r, nil
}

func (v *Vault) Clear(before time.Time, pinned bool) error {
	unlock, err := v.lock()
	if err != nil {
		return err
	}
	defer unlock()
	ids, err := v.ids(live)
	if err != nil {
		return err
	}
	for _, id := range ids {
		if !pinned || !before.IsZero() {
			it, err := v.item(id)
			if err != nil {
				if errors.Is(err, ErrDamaged) && before.IsZero() {
					err = os.Remove(v.path(id, live))
				}
				if err != nil && !errors.Is(err, ErrDamaged) {
					return err
				}
				continue
			}
			if it.Pinned > 0 && !pinned || !before.IsZero() && it.At >= before.UnixMilli() {
				continue
			}
		}
		if err := os.Remove(v.path(id, live)); err != nil {
			return err
		}
	}
	if !before.IsZero() {
		return nil
	}
	old, err := v.ids(gone)
	if err != nil {
		return err
	}
	for _, id := range old {
		if err := os.Remove(v.path(id, gone)); err != nil {
			return err
		}
	}
	return nil
}

func (v *Vault) Sealed() (bool, error) {
	s, err := v.state()
	return s.Sealed, err
}

func (v *Vault) Unlock() error {
	_, err := v.writeKey()
	return err
}

func (v *Vault) Seal() error {
	unlock, err := v.lock()
	if err != nil {
		return err
	}
	defer unlock()
	s, err := v.state()
	if err != nil {
		return err
	}
	if s.Check == "" {
		k := make([]byte, 32)
		_, _ = rand.Read(k)
		if err := v.Keys.Set(base64.StdEncoding.EncodeToString(k)); err != nil {
			return err
		}
		s.Check = check(k)
	} else if _, err := v.key(); err != nil {
		return err
	}
	s.Sealed = true
	if err := v.setState(s); err != nil {
		return err
	}
	return v.convert(true)
}

func (v *Vault) Unseal() error {
	unlock, err := v.lock()
	if err != nil {
		return err
	}
	defer unlock()
	s, err := v.state()
	if err != nil || s.Check == "" {
		return err
	}
	if _, err := v.key(); err != nil {
		return err
	}
	s.Sealed = false
	if err := v.setState(s); err != nil {
		return err
	}
	if err := errors.Join(v.convert(false), v.syncDir()); err != nil {
		return err
	}
	if err := v.setState(state{}); err != nil {
		return err
	}
	v.secret = nil
	return v.Keys.Delete()
}

func (v *Vault) Reset() error {
	if err := v.Clear(time.Time{}, true); err != nil {
		return err
	}
	unlock, err := v.lock()
	if err != nil {
		return err
	}
	defer unlock()
	if err := os.Remove(filepath.Join(v.Dir, stateName)); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	v.secret = nil
	return v.Keys.Delete()
}

func (v *Vault) convert(sealed bool) error {
	var bad error
	for _, ext := range []string{live, gone} {
		ids, err := v.ids(ext)
		if err != nil {
			return err
		}
		for _, id := range ids {
			p := v.path(id, ext)
			e, err := openEntry(p, v.key)
			if err == nil {
				is := e.Sealed
				e.Close()
				if is == sealed {
					continue
				}
				err = v.rewrite(p, p, nil)
			}
			if errors.Is(err, ErrDamaged) {
				bad = err
				continue
			}
			if err != nil {
				return err
			}
		}
	}
	return bad
}
