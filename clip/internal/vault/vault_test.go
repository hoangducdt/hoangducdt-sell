package vault

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	"image/png"
	"io"
	"io/fs"
	"iter"
	"math/rand/v2"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"sell-clip/internal/keyring"
)

type ring struct {
	secret string
	locked bool
	gets   int
}

func (r *ring) Get() (string, error) {
	r.gets++
	if r.locked {
		return "", keyring.ErrLocked
	}
	if r.secret == "" {
		return "", keyring.ErrLost
	}
	return r.secret, nil
}

func (r *ring) Set(s string) error {
	if r.locked {
		return keyring.ErrLocked
	}
	r.secret = s
	return nil
}

func (r *ring) Delete() error { r.secret = ""; return nil }

func open(t *testing.T, dir string, r *ring, l Limits) *Vault {
	t.Helper()
	v, err := Open(dir, r, l)
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func fresh(t *testing.T, sealed bool, l Limits) (*Vault, *ring) {
	t.Helper()
	r := &ring{}
	v := open(t, filepath.Join(t.TempDir(), "clip"), r, l)
	if sealed {
		must(t, v.Seal())
	}
	return v, r
}

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func add(t *testing.T, v *Vault, s string) int64 {
	t.Helper()
	id, err := v.Store(strings.NewReader(s))
	must(t, err)
	return id
}

func list(t *testing.T, v *Vault) []Item {
	t.Helper()
	items, damaged, err := v.List()
	must(t, err)
	if damaged != 0 {
		t.Fatalf("%d damaged", damaged)
	}
	return items
}

func texts(t *testing.T, v *Vault) []string {
	t.Helper()
	var out []string
	for _, it := range list(t, v) {
		out = append(out, body(t, v, it.ID))
	}
	return out
}

func body(t *testing.T, v *Vault, id int64) string {
	t.Helper()
	var b bytes.Buffer
	must(t, v.Get(id, &b))
	return b.String()
}

func want(t *testing.T, v *Vault, w ...string) {
	t.Helper()
	if got := texts(t, v); !slices.Equal(got, w) {
		t.Fatalf("got %q want %q", got, w)
	}
}

func disk(t *testing.T, dir string) []byte {
	t.Helper()
	var all []byte
	d, err := os.ReadDir(dir)
	must(t, err)
	for _, e := range d {
		b, err := os.ReadFile(filepath.Join(dir, e.Name()))
		must(t, err)
		all = append(append(append(all, e.Name()...), 0), b...)
	}
	return all
}

func both(t *testing.T, f func(t *testing.T, sealed bool)) {
	for _, s := range []bool{false, true} {
		t.Run(fmt.Sprintf("sealed=%v", s), func(t *testing.T) { f(t, s) })
	}
}

func TestStoreListGetDelete(t *testing.T) {
	both(t, func(t *testing.T, sealed bool) {
		v, _ := fresh(t, sealed, Limits{})
		add(t, v, "one")
		two := add(t, v, "  hai\n\n dòng\t2 ")
		add(t, v, "three")
		want(t, v, "three", "  hai\n\n dòng\t2 ", "one")
		if p := list(t, v)[1].Preview; p != "hai dòng 2" {
			t.Fatal(p)
		}
		must(t, v.Delete(two, false))
		want(t, v, "three", "one")
		if err := v.Get(two, io.Discard); !errors.Is(err, ErrNotFound) {
			t.Fatal(err)
		}
		must(t, v.Undelete(two))
		want(t, v, "three", "  hai\n\n dòng\t2 ", "one")
		must(t, v.Delete(two, true))
		if err := v.Undelete(two); !errors.Is(err, ErrNotFound) {
			t.Fatal(err)
		}
	})
}

func TestNothingReadableOnDiskWhenSealed(t *testing.T) {
	v, r := fresh(t, true, Limits{})
	id := add(t, v, "sesame-secret-words")
	must(t, v.Mark(id, func(m *Meta) { m.Tags = []string{"bankcard"} }))
	add(t, v, string(picture(t, 40, 30)))
	must(t, v.Delete(id, false))
	all := disk(t, v.Dir)
	for _, s := range []string{"sesame", "bankcard", "text/plain", "image", "png", "PNG", "preview", r.secret} {
		if bytes.Contains(all, []byte(s)) {
			t.Errorf("%q is readable on disk", s)
		}
	}
}

func TestSizesOfTextAndPictureDetailsLookAlike(t *testing.T) {
	v, _ := fresh(t, true, Limits{})
	pic := picture(t, 40, 30)
	a := add(t, v, string(pic))
	b := add(t, v, strings.Repeat("ế", len(pic)/3)+strings.Repeat("x", len(pic)%3))
	fa, _ := os.Stat(v.path(a, live))
	fb, _ := os.Stat(v.path(b, live))
	if fa.Size() != fb.Size() {
		t.Fatalf("%d %d", fa.Size(), fb.Size())
	}
}

func TestLockedOrLostKeyKeepsHistoryAndWritesNothing(t *testing.T) {
	v, r := fresh(t, true, Limits{})
	add(t, v, "kept")
	before := disk(t, v.Dir)
	for name, c := range map[string]struct {
		change func(*ring)
		want   error
	}{
		"locked":  {func(r *ring) { r.locked = true }, keyring.ErrLocked},
		"missing": {func(r *ring) { r.secret = "" }, keyring.ErrLost},
		"another": {func(r *ring) { r.secret = strings.Repeat("A", 43) + "=" }, keyring.ErrLost},
		"garbage": {func(r *ring) { r.secret = "??" }, keyring.ErrLost},
	} {
		x := &ring{secret: r.secret}
		c.change(x)
		w := open(t, v.Dir, x, Limits{})
		_, err := w.Store(strings.NewReader("never in the clear"))
		if !errors.Is(err, c.want) {
			t.Errorf("%s: store %v", name, err)
		}
		if _, _, err := w.List(); !errors.Is(err, c.want) {
			t.Errorf("%s: list %v", name, err)
		}
		if err := w.Seal(); !errors.Is(err, c.want) {
			t.Errorf("%s: seal %v", name, err)
		}
		if err := w.Unseal(); !errors.Is(err, c.want) {
			t.Errorf("%s: unseal %v", name, err)
		}
		if err := w.Clear(time.Time{}, false); !errors.Is(err, c.want) {
			t.Errorf("%s: clear %v", name, err)
		}
		if !bytes.Equal(before, disk(t, v.Dir)) {
			t.Fatalf("%s: the folder changed", name)
		}
	}
	want(t, open(t, v.Dir, r, Limits{}), "kept")
}

func TestSealFailsWithoutAKeyringAndLeavesPlainHistory(t *testing.T) {
	v, r := fresh(t, false, Limits{})
	add(t, v, "a")
	r.locked = true
	if err := v.Seal(); !errors.Is(err, keyring.ErrLocked) {
		t.Fatal(err)
	}
	if s, _ := v.Sealed(); s {
		t.Fatal("marked sealed")
	}
	want(t, v, "a")
}

func TestSealAndUnsealConvertEverythingDeletedOnesToo(t *testing.T) {
	v, r := fresh(t, false, Limits{})
	a := add(t, v, "alpha-words")
	b := add(t, v, "beta-words")
	must(t, v.Mark(a, func(m *Meta) { m.Pinned = 5; m.Tags = []string{"x"} }))
	must(t, v.Delete(b, false))
	old := list(t, v)
	must(t, v.Seal())
	if all := disk(t, v.Dir); bytes.Contains(all, []byte("words")) {
		t.Fatal("readable after sealing")
	}
	must(t, v.Undelete(b))
	want(t, v, "beta-words", "alpha-words")
	if n := list(t, v)[1]; n.At != old[0].At || n.Pinned != 5 || n.Tags[0] != "x" {
		t.Fatalf("%+v", n)
	}
	must(t, v.Unseal())
	if r.secret != "" {
		t.Fatal("the key stays after unsealing")
	}
	want(t, open(t, v.Dir, r, Limits{}), "beta-words", "alpha-words")
	must(t, v.Seal())
	want(t, v, "beta-words", "alpha-words")
}

func TestInterruptedSealIsFinishedByTheNextOne(t *testing.T) {
	v, _ := fresh(t, false, Limits{})
	add(t, v, "first-words")
	plain, err := os.ReadFile(v.path(list(t, v)[0].ID, live))
	must(t, err)
	must(t, v.Seal())
	must(t, os.WriteFile(v.path(7, live), plain, 0o600))
	want(t, v, "first-words", "first-words")
	must(t, v.Seal())
	if bytes.Contains(disk(t, v.Dir), []byte("first-words")) {
		t.Fatal("left readable")
	}
}

func TestSameContentMovesToTheTopWithItsPinAndTags(t *testing.T) {
	both(t, func(t *testing.T, sealed bool) {
		v, _ := fresh(t, sealed, Limits{})
		a := add(t, v, "a")
		add(t, v, "b")
		must(t, v.Mark(a, func(m *Meta) { m.Pinned = 5; m.Tags = []string{"t"} }))
		add(t, v, "a")
		want(t, v, "a", "b")
		if it := list(t, v)[0]; it.Pinned != 5 || !slices.Equal(it.Tags, []string{"t"}) {
			t.Fatalf("%+v", it)
		}
	})
}

func TestReplaceKeepsPinAndTags(t *testing.T) {
	v, _ := fresh(t, true, Limits{})
	a := add(t, v, "a")
	add(t, v, "b")
	must(t, v.Mark(a, func(m *Meta) { m.Pinned = 5; m.Tags = []string{"t"} }))
	_, err := v.Replace(a, strings.NewReader("edited"))
	must(t, err)
	want(t, v, "edited", "b")
	if it := list(t, v)[0]; it.Pinned != 5 || it.Preview != "edited" || !slices.Equal(it.Tags, []string{"t"}) {
		t.Fatalf("%+v", it)
	}
	if _, err := v.Replace(1, strings.NewReader("x")); !errors.Is(err, ErrNotFound) {
		t.Fatal(err)
	}
}

func TestItemLimitSparesPins(t *testing.T) {
	v, _ := fresh(t, false, Limits{Items: 3})
	must(t, v.Mark(add(t, v, "pin"), func(m *Meta) { m.Pinned = 5 }))
	for i := range 6 {
		add(t, v, fmt.Sprint(i))
	}
	want(t, v, "5", "4", "3", "pin")
}

func TestByteLimitDropsOldBigOnesBeforeText(t *testing.T) {
	v, _ := fresh(t, true, Limits{Bytes: 5 << 20})
	add(t, v, "text")
	big := func(c string) string { return strings.Repeat(c, 2<<20) }
	add(t, v, big("a"))
	add(t, v, big("b"))
	add(t, v, big("c"))
	want(t, v, big("c"), big("b"), "text")
}

func TestTooBigIsRefusedAndLeavesNothing(t *testing.T) {
	v, _ := fresh(t, true, Limits{ItemBytes: 3 << 20})
	add(t, v, strings.Repeat("a", 3<<20))
	n := len(disk(t, v.Dir))
	if _, err := v.Store(strings.NewReader(strings.Repeat("b", 3<<20+1))); !errors.Is(err, ErrTooBig) {
		t.Fatal(err)
	}
	if len(disk(t, v.Dir)) != n {
		t.Fatal("something stays on disk")
	}
}

func TestEmptyAndBlankAreNotKept(t *testing.T) {
	v, _ := fresh(t, false, Limits{})
	for _, s := range []string{"", " ", "\n\t \n"} {
		if _, err := v.Store(strings.NewReader(s)); !errors.Is(err, ErrEmpty) {
			t.Errorf("%q: %v", s, err)
		}
	}
	want(t, v)
}

func picture(t *testing.T, w, h int) []byte {
	t.Helper()
	m := image.NewNRGBA(image.Rect(0, 0, w, h))
	r := rand.New(rand.NewPCG(1, 2))
	for i := range m.Pix {
		m.Pix[i] = byte(r.Uint32())
	}
	var b bytes.Buffer
	must(t, png.Encode(&b, m))
	return b.Bytes()
}

func TestPictureOverFiveMegabytes(t *testing.T) {
	both(t, func(t *testing.T, sealed bool) {
		v, _ := fresh(t, sealed, Limits{})
		p := picture(t, 1500, 1200)
		if len(p) < 6<<20 {
			t.Fatal("too small for the test: ", len(p))
		}
		id := add(t, v, string(p))
		it := list(t, v)[0]
		if it.Mime != "image/png" || it.Width != 1500 || it.Height != 1200 || it.Size != int64(len(p)) || it.Preview != "" {
			t.Fatalf("%+v", it)
		}
		if body(t, v, id) != string(p) {
			t.Fatal("changed")
		}
	})
}

func TestSizesAroundTheChunk(t *testing.T) {
	both(t, func(t *testing.T, sealed bool) {
		v, _ := fresh(t, sealed, Limits{})
		for _, n := range []int{1, chunkLen - 1, chunkLen, chunkLen + 1, 2 * chunkLen, 2*chunkLen + 7} {
			s := strings.Repeat("k", n)
			if got := body(t, v, add(t, v, s)); got != s {
				t.Errorf("%d: %d bytes back", n, len(got))
			}
		}
	})
}

func TestDescribe(t *testing.T) {
	long := strings.Repeat("ế", 150)
	for _, c := range []struct{ in, mime, preview string }{
		{"xin chào", "text/plain", "xin chào"},
		{long, "text/plain", strings.Repeat("ế", 100) + "…"},
		{strings.Repeat("ế", 100), "text/plain", strings.Repeat("ế", 100)},
		{"<html><body>x", "text/plain", "<html><body>x"},
		{"%PDF-1.7 words", "text/plain", "%PDF-1.7 words"},
		{"a\x00b", "application/octet-stream", ""},
		{"\xff\xfe\x01", "application/octet-stream", ""},
		{"RIFF\x00\x00\x00\x00WEBPVP8 ", "image/webp", ""},
	} {
		if m := describe([]byte(c.in), int64(len(c.in))); m.Mime != c.mime || m.Preview != c.preview {
			t.Errorf("%q: %+v", c.in, m)
		}
	}
	if m := describe([]byte("cut here \xe1\xba"), 1<<30); m.Mime != "text/plain" {
		t.Errorf("a letter cut at the end of the first part: %+v", m)
	}
}

func TestDamageIsFoundAndDoesNotHideTheRest(t *testing.T) {
	both(t, func(t *testing.T, sealed bool) {
		v, _ := fresh(t, sealed, Limits{})
		add(t, v, "good")
		id := add(t, v, strings.Repeat("bad ", 100))
		p := v.path(id, live)
		whole, err := os.ReadFile(p)
		must(t, err)
		start := len(magic) + 1
		if sealed {
			start += saltLen
		}
		flipped := bytes.Clone(whole)
		flipped[start+5] ^= 1
		must(t, os.WriteFile(p, flipped, 0o600))
		var out bytes.Buffer
		if err := v.Get(id, &out); !errors.Is(err, ErrDamaged) || out.Len() != 0 {
			t.Fatalf("%v, %d bytes given", err, out.Len())
		}
		for _, cut := range []int{0, 3, len(magic), start, start + 50, len(whole) - 1, len(whole) - 5} {
			must(t, os.WriteFile(p, whole[:cut], 0o600))
			items, damaged, err := v.List()
			if err != nil || damaged != 1 || len(items) != 1 {
				t.Errorf("cut at %d: %d items, %d damaged, %v", cut, len(items), damaged, err)
			}
		}
		add(t, v, "after")
		must(t, v.Clear(time.Time{}, false))
		want(t, v)
	})
}

func TestClear(t *testing.T) {
	v, _ := fresh(t, true, Limits{})
	now := time.Now()
	v.Now = func() time.Time { return now.Add(-5 * time.Hour) }
	add(t, v, "old")
	must(t, v.Mark(add(t, v, "old pin"), func(m *Meta) { m.Pinned = 5 }))
	v.Now = func() time.Time { return now }
	add(t, v, "new")
	gone := add(t, v, "deleted")
	must(t, v.Delete(gone, false))
	must(t, v.Clear(now.Add(-time.Hour), false))
	want(t, v, "new", "old pin")
	must(t, v.Clear(time.Time{}, false))
	want(t, v, "old pin")
	if err := v.Undelete(gone); !errors.Is(err, ErrNotFound) {
		t.Fatal("a deleted entry outlives clearing: ", err)
	}
	must(t, v.Clear(time.Time{}, true))
	want(t, v)
}

func TestResetWorksWithoutTheKey(t *testing.T) {
	v, r := fresh(t, true, Limits{})
	add(t, v, "a")
	r.secret = ""
	w := open(t, v.Dir, r, Limits{})
	must(t, w.Reset())
	add(t, w, "b")
	want(t, w, "b")
}

func TestLeftoversAreSweptAfterAnHour(t *testing.T) {
	v, _ := fresh(t, false, Limits{})
	stale, recent := filepath.Join(v.Dir, partPrefix+"1"), filepath.Join(v.Dir, partPrefix+"2")
	for _, p := range []string{stale, recent} {
		must(t, os.WriteFile(p, []byte("x"), 0o600))
	}
	id := add(t, v, "gone")
	must(t, v.Delete(id, false))
	past := time.Now().Add(-2 * time.Hour)
	must(t, os.Chtimes(stale, past, past))
	must(t, os.Chtimes(v.path(id, gone), past, past))
	add(t, v, "next")
	if _, err := os.Stat(stale); err == nil {
		t.Error("an old part stays")
	}
	if _, err := os.Stat(recent); err != nil {
		t.Error("a part another program is writing is removed")
	}
	if err := v.Undelete(id); !errors.Is(err, ErrNotFound) {
		t.Error("a deleted entry stays for good")
	}
}

func TestManyWritersLoseNothing(t *testing.T) {
	v, r := fresh(t, true, Limits{})
	var wg sync.WaitGroup
	for i := range 24 {
		w := open(t, v.Dir, &ring{secret: r.secret}, Limits{})
		wg.Go(func() {
			if _, err := w.Store(strings.NewReader(fmt.Sprint("item ", i))); err != nil {
				t.Error(err)
			}
		})
	}
	wg.Wait()
	if n := len(list(t, v)); n != 24 {
		t.Fatal(n)
	}
}

func TestSealWhileAnEntryIsComingIn(t *testing.T) {
	v, r := fresh(t, false, Limits{})
	in, out := io.Pipe()
	done := make(chan error)
	go func() { _, err := v.Store(in); done <- err }()
	_, _ = out.Write(bytes.Repeat([]byte("slow-words "), 200000))
	must(t, open(t, v.Dir, r, Limits{}).Seal())
	out.Close()
	must(t, <-done)
	if bytes.Contains(disk(t, v.Dir), []byte("slow-words")) {
		t.Fatal("readable")
	}
	if len(list(t, v)) != 1 {
		t.Fatal("lost")
	}
}

func TestClockGoingBackKeepsTheOrder(t *testing.T) {
	v, _ := fresh(t, false, Limits{})
	add(t, v, "a")
	v.Now = func() time.Time { return time.Now().Add(-time.Hour) }
	add(t, v, "b")
	want(t, v, "b", "a")
}

func TestPrivateFiles(t *testing.T) {
	v, _ := fresh(t, false, Limits{})
	id := add(t, v, "a")
	d, _ := os.Stat(v.Dir)
	f, _ := os.Stat(v.path(id, live))
	if d.Mode().Perm() != 0o700 || f.Mode().Perm() != 0o600 {
		t.Fatal(d.Mode(), f.Mode())
	}
}

func incoming(list ...Incoming) iter.Seq2[Incoming, error] {
	return func(yield func(Incoming, error) bool) {
		for _, x := range list {
			if !yield(x, nil) {
				return
			}
		}
	}
}

func TestImportGoesBelowWhatIsThereInOrder(t *testing.T) {
	both(t, func(t *testing.T, sealed bool) {
		v, _ := fresh(t, sealed, Limits{})
		add(t, v, "here")
		add(t, v, "newest")
		in := []Incoming{{Body: []byte("i1"), Tags: []string{"t"}}, {Body: []byte("here"), Pinned: 9, Tags: []string{"u"}}, {Body: []byte(" ")}, {Body: []byte("i2"), Pinned: 3}}
		for run, added := range []int{2, 0} {
			n, err := v.Import(incoming(in...))
			must(t, err)
			if n.Added != added {
				t.Fatalf("run %d added %d", run, n)
			}
			want(t, v, "newest", "here", "i1", "i2")
		}
		l := list(t, v)
		if l[1].Pinned != 9 || l[1].Tags[0] != "u" || l[2].Tags[0] != "t" || l[3].Pinned != 3 {
			t.Fatalf("%+v", l)
		}
	})
}

func TestImportWhileLockedAddsNothing(t *testing.T) {
	v, r := fresh(t, true, Limits{})
	r2 := &ring{secret: r.secret, locked: true}
	w := open(t, v.Dir, r2, Limits{})
	if n, err := w.Import(incoming(Incoming{Body: []byte("x")})); n.Added != 0 || !errors.Is(err, keyring.ErrLocked) {
		t.Fatal(n, err)
	}
}

func TestForget(t *testing.T) {
	v, _ := fresh(t, true, Limits{})
	add(t, v, "pass")
	add(t, v, "pass2")
	must(t, v.Forget(strings.NewReader("pass")))
	want(t, v, "pass2")
	if err := v.Forget(strings.NewReader("pass")); !errors.Is(err, ErrNotFound) {
		t.Fatal(err)
	}
}

func TestNewestSkipsADamagedOne(t *testing.T) {
	v, _ := fresh(t, true, Limits{})
	if _, err := v.Newest(); !errors.Is(err, ErrNotFound) {
		t.Fatal(err)
	}
	a := add(t, v, "a")
	must(t, os.WriteFile(v.path(add(t, v, "b"), live), []byte("x"), 0o600))
	if id, err := v.Newest(); err != nil || id != a {
		t.Fatal(id, err)
	}
}

func TestThumb(t *testing.T) {
	v, _ := fresh(t, true, Limits{})
	small, big := picture(t, 100, 40), picture(t, 1200, 300)
	a, b := add(t, v, string(small)), add(t, v, string(big))
	var out bytes.Buffer
	must(t, v.Thumb(a, 256, &out))
	if out.String() != string(small) {
		t.Fatal("a small picture is not given as it is")
	}
	out.Reset()
	must(t, v.Thumb(b, 256, &out))
	if c, err := png.DecodeConfig(&out); err != nil || c.Width != 256 || c.Height != 64 {
		t.Fatal(c, err)
	}
	if err := v.Thumb(add(t, v, "text"), 256, io.Discard); !errors.Is(err, ErrNoThumb) {
		t.Fatal(err)
	}
}

func TestShrinkKeepsColoursNextToClearPixels(t *testing.T) {
	m := image.NewNRGBA(image.Rect(0, 0, 4, 4))
	for i := 0; i < len(m.Pix); i += 8 {
		copy(m.Pix[i:], []byte{200, 100, 50, 255})
	}
	s := Shrink(m, 2)
	if got := s.Pix[:4]; !slices.Equal(got, []byte{200, 100, 50, 127}) {
		t.Fatal(got)
	}
}

func TestAnUndeletedEntryNeverTakesTheNumberOfANewerOne(t *testing.T) {
	both(t, func(t *testing.T, sealed bool) {
		v, _ := fresh(t, sealed, Limits{})
		at := time.Now()
		v.Now = func() time.Time { return at }
		_, err := v.Import(incoming(Incoming{Body: []byte("A")}, Incoming{Body: []byte("B")}))
		must(t, err)
		l := list(t, v)
		must(t, v.Delete(l[len(l)-1].ID, false))
		_, err = v.Import(incoming(Incoming{Body: []byte("C")}))
		must(t, err)
		must(t, v.Undelete(l[len(l)-1].ID))
		if got := texts(t, v); !slices.Contains(got, "B") || !slices.Contains(got, "C") {
			t.Fatalf("got %q", got)
		}

		w, _ := fresh(t, sealed, Limits{})
		w.Now = func() time.Time { return at }
		add(t, w, "X")
		y := add(t, w, "Y")
		must(t, w.Delete(y, false))
		add(t, w, "Z")
		must(t, w.Undelete(y))
		if got := texts(t, w); !slices.Contains(got, "Y") || !slices.Contains(got, "Z") {
			t.Fatalf("got %q", got)
		}
	})
}

func TestNeitherDeleteNorUndeleteWritesOverAnotherEntryWithTheSameNumber(t *testing.T) {
	both(t, func(t *testing.T, sealed bool) {
		v, _ := fresh(t, sealed, Limits{})
		b := add(t, v, "B")
		c := add(t, v, "C")
		raw, err := os.ReadFile(v.path(b, live))
		must(t, err)
		must(t, os.Remove(v.path(b, live)))
		must(t, os.Remove(v.path(c, live)))
		must(t, os.WriteFile(v.path(c, gone), raw, 0o600))
		v2 := add(t, v, "C")
		must(t, os.Rename(v.path(v2, live), v.path(c, live)))
		if err := v.Undelete(c); !errors.Is(err, ErrTaken) {
			t.Fatalf("undelete over another entry: %v", err)
		}
		if err := v.Delete(c, false); !errors.Is(err, ErrTaken) {
			t.Fatalf("delete over another entry: %v", err)
		}
		want(t, v, "C")
		if got, _ := os.ReadFile(v.path(c, gone)); !bytes.Equal(got, raw) {
			t.Fatal("the deleted entry was written over")
		}
	})
}

func TestAHalfDoneMoveBetweenLiveAndGoneIsFinished(t *testing.T) {
	both(t, func(t *testing.T, sealed bool) {
		v, _ := fresh(t, sealed, Limits{})
		a := add(t, v, "A")
		must(t, os.Link(v.path(a, live), v.path(a, gone)))
		must(t, v.Delete(a, false))
		want(t, v)
		if _, err := os.Lstat(v.path(a, gone)); err != nil {
			t.Fatal(err)
		}
		must(t, os.Link(v.path(a, gone), v.path(a, live)))
		must(t, v.Undelete(a))
		want(t, v, "A")
		if _, err := os.Lstat(v.path(a, gone)); !errors.Is(err, fs.ErrNotExist) {
			t.Fatalf("the gone name stayed: %v", err)
		}
	})
}

func TestImportSaysWhatDidNotComeAcross(t *testing.T) {
	both(t, func(t *testing.T, sealed bool) {
		v, _ := fresh(t, sealed, Limits{Items: 3, ItemBytes: 10})
		add(t, v, "here")
		in := []Incoming{{Body: []byte("i1")}, {Body: []byte("far too big for this")}, {Body: []byte("i2")}, {Body: []byte("i3")}, {Body: []byte("i4")}, {Body: []byte("p"), Pinned: 2}}
		r, err := v.Import(incoming(in...))
		must(t, err)
		if r.Added != 5 || r.TooBig != 1 || r.Dropped != 2 {
			t.Fatalf("%+v", r)
		}
		if r.Left() != 3 {
			t.Fatalf("left %d", r.Left())
		}
	})
}
