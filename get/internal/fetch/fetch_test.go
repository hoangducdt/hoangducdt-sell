package fetch

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"math/rand"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type origin struct {
	mu       sync.Mutex
	data     []byte
	etag     string
	modified string
	ranges   bool
	name     string
	status   int
	cutAfter int
	asked    []string
	slow     time.Duration
	hang     atomic.Bool
	limit    atomic.Int64
	sent     atomic.Int64
}

func (o *origin) set(f func()) { o.mu.Lock(); f(); o.mu.Unlock() }

func (o *origin) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	o.mu.Lock()
	data, etag, modified, ranges, status, cut, slow := o.data, o.etag, o.modified, o.ranges, o.status, o.cutAfter, o.slow
	o.asked = append(o.asked, r.Header.Get("Range"))
	name := o.name
	o.mu.Unlock()
	if status != 0 {
		w.WriteHeader(status)
		return
	}
	if name != "" {
		w.Header().Set("Content-Disposition", name)
	}
	if etag != "" {
		w.Header().Set("ETag", etag)
	}
	if modified != "" {
		w.Header().Set("Last-Modified", modified)
	}
	from, to := 0, len(data)
	want := r.Header.Get("Range")
	if ir := r.Header.Get("If-Range"); ir != "" && ir != etag && ir != modified {
		want = ""
	}
	if ranges && want != "" {
		ab := strings.SplitN(strings.TrimPrefix(want, "bytes="), "-", 2)
		from, _ = strconv.Atoi(ab[0])
		if ab[1] != "" {
			to, _ = strconv.Atoi(ab[1])
			to = min(to+1, len(data))
		}
		if from >= len(data) {
			w.Header().Set("Content-Range", fmt.Sprintf("bytes */%d", len(data)))
			w.WriteHeader(416)
			return
		}
		w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", from, to-1, len(data)))
		w.Header().Set("Content-Length", strconv.Itoa(to-from))
		w.WriteHeader(206)
	} else {
		w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	}
	body := data[from:to]
	for sent := 0; len(body) > 0; {
		n := min(len(body), 32<<10)
		if cut > 0 && sent+n > cut {
			w.Write(body[:cut-sent])
			w.(http.Flusher).Flush()
			panic(http.ErrAbortHandler)
		}
		if _, err := w.Write(body[:n]); err != nil {
			return
		}
		sent += n
		body = body[n:]
		o.sent.Add(int64(n))
		if slow > 0 || o.hang.Load() {
			w.(http.Flusher).Flush()
			time.Sleep(slow)
		}
		for (o.hang.Load() || o.limit.Load() > 0 && o.sent.Load() >= o.limit.Load()) && r.Context().Err() == nil {
			time.Sleep(5 * time.Millisecond)
		}
	}
}

func random(n int, seed int64) []byte {
	b := make([]byte, n)
	rand.New(rand.NewSource(seed)).Read(b)
	return b
}

func setup(t *testing.T, o *origin) (string, string) {
	t.Helper()
	s := httptest.NewServer(o)
	t.Cleanup(s.Close)
	return s.URL + "/tep.bin", t.TempDir()
}

var quick = Tuning{Parts: 4, SmallPart: 128 << 10, Backoff: time.Millisecond, Tries: 5, Stall: 5 * time.Second}

func task(f File) *Task { return NewTask(f, NewClient(), &Bucket{}, quick, func() {}) }

func left(t *testing.T, dir string) []string {
	t.Helper()
	es, _ := os.ReadDir(dir)
	var out []string
	for _, e := range es {
		out = append(out, e.Name())
	}
	return out
}

func code(err error) string {
	var tr *Trouble
	if errors.As(err, &tr) {
		return tr.Code
	}
	return fmt.Sprint(err)
}

func same(t *testing.T, path string, want []byte) {
	t.Helper()
	got, err := os.ReadFile(path)
	if err != nil || !bytes.Equal(got, want) {
		t.Fatalf("%s: %d bytes, err %v, want %d", path, len(got), err, len(want))
	}
}

func TestSeveralPartsMakeTheSameFile(t *testing.T) {
	o := &origin{data: random(3<<20+17, 1), ranges: true, etag: `"a"`}
	link, dir := setup(t, o)
	sum := sha256.Sum256(o.data)
	k := task(File{URL: link, Dir: dir, Hash: strings.ToUpper(hex.EncodeToString(sum[:]))})
	if err := k.Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	same(t, filepath.Join(dir, "tep.bin"), o.data)
	if len(o.asked) != 4 || len(left(t, dir)) != 1 {
		t.Fatalf("asked %v, left %v", o.asked, left(t, dir))
	}
}

func stopMidway(t *testing.T, o *origin, f File) File {
	t.Helper()
	saved, _ := stopTwice(t, o, f)
	return saved
}

func stopTwice(t *testing.T, o *origin, f File) (before, after File) {
	t.Helper()
	enough := int64(len(o.data) / 4)
	o.sent.Store(0)
	o.limit.Store(2 * enough)
	defer o.limit.Store(0)
	o.set(func() { o.slow = 3 * time.Millisecond })
	ctx, cancel := context.WithCancel(context.Background())
	k := task(f)
	done := make(chan error)
	go func() { done <- k.Run(ctx) }()
	for end := time.Now().Add(5 * time.Second); k.File().Got() < enough && time.Now().Before(end); {
		time.Sleep(time.Millisecond)
	}
	saved := k.Durable()
	time.Sleep(20 * time.Millisecond)
	cancel()
	if err := <-done; !errors.Is(err, context.Canceled) {
		t.Fatalf("stopped with %v", err)
	}
	o.set(func() { o.slow = 0; o.asked = nil })
	if saved.Got() == 0 || saved.Got() >= int64(len(o.data)) {
		t.Fatalf("stopped at %d", saved.Got())
	}
	return saved, k.File()
}

func TestStoppedThenResumedFromAnOlderRecord(t *testing.T) {
	for _, o := range []*origin{{etag: `"a"`}, {modified: "Mon, 28 Dec 2026 10:00:00 GMT"}, {etag: `W/"a"`}, {}} {
		o.data, o.ranges = random(2<<20, 2), true
		link, dir := setup(t, o)
		saved := stopMidway(t, o, File{URL: link, Dir: dir})
		if err := task(saved).Run(context.Background()); err != nil {
			t.Fatalf("%q %q: %v", o.etag, o.modified, err)
		}
		same(t, filepath.Join(dir, "tep.bin"), o.data)
		for _, r := range o.asked {
			if r == "bytes=0-" {
				t.Fatalf("started over: %v", o.asked)
			}
		}
	}
}

func TestAFileChangedOnTheServerIsNeverMixed(t *testing.T) {
	for _, c := range []struct{ before, after [2]string }{
		{[2]string{`"a"`, ""}, [2]string{`"b"`, ""}}, {[2]string{"", "Mon, 28 Dec 2026 10:00:00 GMT"}, [2]string{"", "Mon, 28 Dec 2026 11:00:00 GMT"}},
		{[2]string{`W/"a"`, ""}, [2]string{`W/"b"`, ""}}, {[2]string{"", ""}, [2]string{"", ""}},
	} {
		o := &origin{data: random(2<<20, 3), ranges: true, etag: c.before[0], modified: c.before[1]}
		link, dir := setup(t, o)
		saved := stopMidway(t, o, File{URL: link, Dir: dir})
		o.set(func() { o.data, o.etag, o.modified = random(2<<20, 4), c.after[0], c.after[1] })
		if got := code(task(saved).Run(context.Background())); got != Changed {
			t.Fatalf("%v: %s", c, got)
		}
		if l := left(t, dir); len(l) != 1 || l[0] != saved.Temp {
			t.Fatalf("left %v", l)
		}
		o.set(func() { o.data = o.data[:1<<20] })
		if got := code(task(saved).Run(context.Background())); got != Changed {
			t.Fatalf("shorter, %v: %s", c, got)
		}
	}
}

func TestAServerWithoutRangesStartsOver(t *testing.T) {
	o := &origin{data: random(1<<20, 5), etag: `"a"`}
	link, dir := setup(t, o)
	saved := stopMidway(t, o, File{URL: link, Dir: dir})
	if saved.Ranged || len(saved.Parts) != 1 {
		t.Fatalf("%+v", saved)
	}
	if err := task(saved).Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	same(t, filepath.Join(dir, "tep.bin"), o.data)
	if l := left(t, dir); len(l) != 1 {
		t.Fatalf("left %v", l)
	}
}

func TestADroppedLineIsTakenUpAgain(t *testing.T) {
	o := &origin{data: random(2<<20, 6), ranges: true, etag: `"a"`, cutAfter: 100 << 10}
	link, dir := setup(t, o)
	if err := task(File{URL: link, Dir: dir}).Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	same(t, filepath.Join(dir, "tep.bin"), o.data)

	whole := &origin{data: random(1<<20, 6), cutAfter: 100 << 10}
	link, dir = setup(t, whole)
	if got := code(task(File{URL: link, Dir: dir}).Run(context.Background())); got != Network {
		t.Fatalf("a server that always cuts: %s", got)
	}
}

func TestAQuietServerIsLeft(t *testing.T) {
	o := &origin{data: random(1<<20, 7), ranges: true, etag: `"a"`}
	o.hang.Store(true)
	link, dir := setup(t, o)
	k := NewTask(File{URL: link, Dir: dir}, NewClient(), &Bucket{}, Tuning{Parts: 1, Stall: 60 * time.Millisecond, Backoff: time.Millisecond, Tries: 3}, func() {})
	time.AfterFunc(150*time.Millisecond, func() { o.hang.Store(false) })
	if err := k.Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	same(t, filepath.Join(dir, "tep.bin"), o.data)
}

func TestAnswersThatAreNotTheFile(t *testing.T) {
	for status, want := range map[int]string{403: Denied, 401: Denied, 404: Gone, 410: Gone, 418: Status, 503: Network} {
		o := &origin{status: status}
		link, dir := setup(t, o)
		if got := code(task(File{URL: link, Dir: dir}).Run(context.Background())); got != want {
			t.Fatalf("%d: %s", status, got)
		}
		if l := left(t, dir); len(l) != 0 {
			t.Fatalf("%d left %v", status, l)
		}
	}
}

func TestAnExpiredLinkKeepsWhatWasFetchedAndANewOneGoesOn(t *testing.T) {
	o := &origin{data: random(2<<20, 8), ranges: true, etag: `"a"`}
	link, dir := setup(t, o)
	saved := stopMidway(t, o, File{URL: link, Dir: dir})
	o.set(func() { o.status = 403 })
	if got := code(task(saved).Run(context.Background())); got != Denied {
		t.Fatal(got)
	}
	o.set(func() { o.status = 0 })
	saved.URL = link + "?token=new"
	if err := task(saved).Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	same(t, filepath.Join(dir, "tep.bin"), o.data)
}

func TestAWrongHashIsNotHandedOver(t *testing.T) {
	o := &origin{data: random(1000, 9), ranges: true}
	link, dir := setup(t, o)
	if got := code(task(File{URL: link, Dir: dir, Hash: strings.Repeat("0", 64)}).Run(context.Background())); got != Mismatch {
		t.Fatal(got)
	}
	if l := left(t, dir); len(l) != 1 || l[0] != "tep.bin.sellpart" {
		t.Fatalf("left %v", l)
	}
	if ValidHash("abc") || ValidHash(strings.Repeat("z", 64)) || !ValidHash(strings.Repeat("a", 128)) {
		t.Fatal("ValidHash")
	}
}

func TestEmptyAndUnknownLength(t *testing.T) {
	o := &origin{data: []byte{}, ranges: true}
	link, dir := setup(t, o)
	if err := task(File{URL: link, Dir: dir}).Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	same(t, filepath.Join(dir, "tep.bin"), nil)
	data := random(300<<10, 10)
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write(data[:1000])
		w.(http.Flusher).Flush()
		w.Write(data[1000:])
	}))
	defer s.Close()
	k := task(File{URL: s.URL + "/luồng", Dir: dir})
	if err := k.Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	same(t, filepath.Join(dir, "luồng"), data)
	if k.File().Size != int64(len(data)) {
		t.Fatal(k.File().Size)
	}
}

func TestAnExistingFileIsNeverOverwritten(t *testing.T) {
	o := &origin{data: random(5000, 11), ranges: true}
	link, dir := setup(t, o)
	outside := filepath.Join(t.TempDir(), "mine")
	os.WriteFile(outside, []byte("mine"), 0o600)
	os.WriteFile(filepath.Join(dir, "tep.bin"), []byte("old"), 0o600)
	os.Symlink(outside, filepath.Join(dir, "tep.bin.sellpart"))
	os.Symlink(outside, filepath.Join(dir, "tep (1).bin"))
	k := task(File{URL: link, Dir: dir})
	if err := k.Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	same(t, filepath.Join(dir, "tep.bin"), []byte("old"))
	same(t, outside, []byte("mine"))
	if k.File().Name != "tep (2).bin" {
		t.Fatal(k.File().Name)
	}
	same(t, filepath.Join(dir, "tep (2).bin"), o.data)
}

func TestAnUnfinishedFileThatWasShortenedOrSwappedIsNotTrusted(t *testing.T) {
	o := &origin{data: random(2<<20, 12), ranges: true, etag: `"a"`}
	link, dir := setup(t, o)
	saved := stopMidway(t, o, File{URL: link, Dir: dir})
	temp := filepath.Join(dir, saved.Temp)
	os.Truncate(temp, 10)
	if got := code(task(saved).Run(context.Background())); got != Lost {
		t.Fatal(got)
	}
	os.Remove(temp)
	outside := filepath.Join(t.TempDir(), "mine")
	os.WriteFile(outside, make([]byte, 3<<20), 0o600)
	os.Symlink(outside, temp)
	if got := code(task(saved).Run(context.Background())); got != Lost {
		t.Fatal(got)
	}
}

func TestNames(t *testing.T) {
	for raw, want := range map[string]string{"../../.bashrc": "bashrc", `..\..\a.txt`: "a.txt", "a/b/": "", "..": "", "  tên tệp.zip ": "tên tệp.zip",
		"a\nb\x00.txt": "ab.txt", "gpj.\u202eexe": "gpj.exe", "\xff\xfe.x": "x"} {
		if got := CleanName(raw); got != want {
			t.Errorf("%q: %q", raw, got)
		}
	}
	long := CleanName(strings.Repeat("ế", 200) + ".tar")
	if len(long) > longestName || !strings.HasSuffix(long, "ế.tar") {
		t.Errorf("%d %q", len(long), long)
	}
	for _, c := range [][3]string{{`attachment; filename="../x.iso"`, "http://h/y", "x.iso"}, {`attachment; filename*=UTF-8''t%C3%AAn%2F..%2Fz.pdf`, "http://h/y", "z.pdf"},
		{"", "http://h/a%20b.zip?x=1", "a b.zip"}, {"", "http://h/", "download"}, {"garbage;;", "http://h/k", "k"}} {
		if got := NameFor(c[0], c[1]); got != c[2] {
			t.Errorf("%v: %q", c, got)
		}
	}
	if numbered("a.tar.gz", 2) != "a (2).tar.gz" {
		t.Error(numbered("a.tar.gz", 2))
	}
}

func TestLinksAndRedirects(t *testing.T) {
	for link, ok := range map[string]bool{"https://a/b": true, "http://a": true, "file:///etc/passwd": false, "ftp://a/b": false, "https://": false, "a": false, "https://a/" + strings.Repeat("x", 9000): false} {
		if ValidLink(link) != ok {
			t.Error(link)
		}
	}
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Location", "file:///etc/passwd")
		w.WriteHeader(302)
	}))
	defer s.Close()
	dir := t.TempDir()
	if got := code(task(File{URL: s.URL, Dir: dir}).Run(context.Background())); got != Unsafe || len(left(t, dir)) != 0 {
		t.Fatal(got, left(t, dir))
	}
	tls := httptest.NewTLSServer(&origin{data: []byte("x")})
	defer tls.Close()
	if got := code(task(File{URL: tls.URL, Dir: dir}).Run(context.Background())); got != Unsafe {
		t.Fatal(got)
	}
}

func TestTheSpeedLimitHolds(t *testing.T) {
	o := &origin{data: random(600<<10, 13), ranges: true}
	link, dir := setup(t, o)
	b := &Bucket{}
	b.SetRate(1 << 20)
	begun := time.Now()
	if err := NewTask(File{URL: link, Dir: dir}, NewClient(), b, quick, func() {}).Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	if took := time.Since(begun); took < 400*time.Millisecond || took > 3*time.Second {
		t.Fatal(took)
	}
}

func TestWithoutAVersionMarkOnlyOneLineIsUsed(t *testing.T) {
	o := &origin{data: random(2<<20, 14), ranges: true}
	link, dir := setup(t, o)
	k := task(File{URL: link, Dir: dir})
	if err := k.Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	if len(o.asked) != 1 {
		t.Fatalf("pieces of what could be two versions: %v", o.asked)
	}
}

func TestAVersionMarkThatWentAwayIsAnotherFile(t *testing.T) {
	o := &origin{data: random(2<<20, 15), ranges: true, etag: `W/"a"`}
	link, dir := setup(t, o)
	saved := stopMidway(t, o, File{URL: link, Dir: dir})
	o.set(func() { o.etag, o.data = "", append(append([]byte{}, o.data[:len(o.data)/2]...), random(1<<20, 16)...) })
	if got := code(task(saved).Run(context.Background())); got != Changed {
		t.Fatal(got)
	}
}

func TestAnotherFileInPlaceOfTheUnfinishedOneIsNotWrittenTo(t *testing.T) {
	o := &origin{data: random(2<<20, 17), ranges: true, etag: `"a"`}
	link, dir := setup(t, o)
	before, after := stopTwice(t, o, File{URL: link, Dir: dir})
	for _, saved := range []File{after, before} {
		temp := filepath.Join(dir, saved.Temp)
		mine := random(3<<20, 18)
		os.Remove(temp)
		os.WriteFile(temp, mine, 0o600)
		if got := code(task(saved).Run(context.Background())); got != Lost {
			t.Fatal(got)
		}
		same(t, temp, mine)
	}
}

func TestAFinishedFileNeverReplacesOneThatIsThere(t *testing.T) {
	dir := t.TempDir()
	from, to := filepath.Join(dir, "part"), filepath.Join(dir, "x")
	os.WriteFile(from, []byte("new"), 0o600)
	os.WriteFile(to, []byte("old"), 0o600)
	for _, move := range []func(string, string) error{renameNew, linkNew, copyNew} {
		if err := move(from, to); !errors.Is(err, fs.ErrExist) {
			t.Fatal(err)
		}
	}
	same(t, to, []byte("old"))
	if err := linkNew(from, to+"1"); err != nil {
		t.Fatal(err)
	}
	if err := renameNew(to+"1", to+"2"); err != nil {
		t.Fatal(err)
	}
	same(t, to+"2", []byte("new"))
	if err := copyNew(to+"2", to+"3"); err != nil {
		t.Fatal(err)
	}
	same(t, to+"3", []byte("new"))
	if l := left(t, dir); len(l) != 2 {
		t.Fatal(l)
	}
	if err := copyNew(to+"4", to+"5"); !errors.Is(err, fs.ErrNotExist) {
		t.Fatal(err)
	}
	if l := left(t, dir); len(l) != 2 {
		t.Fatal(l)
	}
}

func TestAWeakMarkIsNotEnoughToSplitOrJoin(t *testing.T) {
	o := &origin{data: random(2<<20, 21), ranges: true, etag: `W/"a"`}
	link, dir := setup(t, o)
	if err := task(File{URL: link, Dir: dir}).Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	if len(o.asked) != 1 {
		t.Fatalf("pieces of what could be two versions: %v", o.asked)
	}
	saved := stopMidway(t, o, File{URL: link, Dir: dir, Wanted: "b"})
	o.set(func() { o.data = random(2<<20, 22) })
	if got := code(task(saved).Run(context.Background())); got != Changed {
		t.Fatal(got)
	}
	o.set(func() { o.modified, o.asked = "Mon, 28 Dec 2026 10:00:00 GMT", nil })
	saved = stopMidway(t, o, File{URL: link, Dir: dir, Wanted: "c"})
	o.set(func() { o.data, o.modified = random(2<<20, 23), "Mon, 28 Dec 2026 11:00:00 GMT" })
	if got := code(task(saved).Run(context.Background())); got != Changed {
		t.Fatal(got)
	}
}

func TestAStrongMarkThatWentAwayIsAnotherFileWhateverItsDate(t *testing.T) {
	when := "Mon, 28 Dec 2026 10:00:00 GMT"
	res := func(status int, tag, date string) *http.Response {
		return &http.Response{StatusCode: status, Header: http.Header{"Etag": {tag}, "Last-Modified": {date}}}
	}
	for _, c := range []struct {
		tag, now, date string
		same           bool
	}{{`"a"`, "", when, false}, {`"a"`, `"a"`, when, true}, {`"a"`, `W/"a"`, when, false}, {`W/"a"`, "", when, true}, {`W/"a"`, `W/"b"`, when, false}, {`W/"a"`, `W/"a"`, "x", false}, {"", "", "", true}} {
		if got := sameFile(File{ETag: c.tag, Modified: when}, res(206, c.now, c.date)); got != c.same {
			t.Errorf("%+v: %v", c, got)
		}
	}
	if sameFile(File{ETag: `W/"a"`}, res(206, "", "")) {
		t.Error("a mark that went away, and no date")
	}
}

func TestOnlyItsOwnUnfinishedFileIsRemoved(t *testing.T) {
	o := &origin{data: random(2<<20, 24), ranges: true, etag: `"a"`}
	link, dir := setup(t, o)
	begun := File{URL: link, Dir: dir, Wanted: "z"}
	{
		o.hang.Store(true)
		ctx, cancel := context.WithCancel(context.Background())
		k := task(begun)
		done := make(chan error)
		go func() { done <- k.Run(ctx) }()
		for k.File().Temp == "" {
			time.Sleep(time.Millisecond)
		}
		begun = k.Durable()
		cancel()
		<-done
		o.hang.Store(false)
		for i := range begun.Parts {
			begun.Parts[i] = Part{From: begun.Parts[i].From, To: begun.Parts[i].To, At: begun.Parts[i].From}
		}
	}
	for _, saved := range []File{begun, stopMidway(t, o, File{URL: link, Dir: dir, Wanted: "b"})} {
		temp := filepath.Join(dir, saved.Temp)
		keep := filepath.Join(dir, "keep")
		os.Rename(temp, keep)
		mine := random(3<<20, 25)
		os.WriteFile(temp, mine, 0o600)
		saved.Drop()
		same(t, temp, mine)
		os.Remove(temp)
		os.WriteFile(temp, nil, 0o600)
		saved.Drop()
		same(t, temp, nil)
		os.WriteFile(temp, mine, 0o600)
		if saved.Got() == 0 {
			if err := task(saved).Run(context.Background()); err != nil {
				t.Fatal(err)
			}
			same(t, temp, mine)
		}
		os.Remove(temp)
		os.Symlink(keep, temp)
		saved.Drop()
		if _, err := os.Lstat(temp); err != nil {
			t.Fatal(err)
		}
		os.Rename(keep, temp)
		saved.Drop()
		if _, err := os.Lstat(temp); err == nil {
			t.Fatal("left its own file behind")
		}
	}
}

func TestCopyingLeavesWhatWasPutInPlaceMeanwhile(t *testing.T) {
	defer func() { pour = io.Copy }()
	for _, swapped := range []string{"from", "to"} {
		dir := t.TempDir()
		from, to := filepath.Join(dir, "from"), filepath.Join(dir, "to")
		os.WriteFile(from, []byte("new"), 0o600)
		pour = func(w io.Writer, r io.Reader) (int64, error) {
			n, err := io.Copy(w, r)
			path := filepath.Join(dir, swapped)
			os.Rename(path, path+".moved")
			os.WriteFile(path, []byte("theirs"), 0o600)
			return n, err
		}
		err := copyNew(from, to)
		same(t, filepath.Join(dir, swapped), []byte("theirs"))
		if swapped == "from" {
			if err != nil {
				t.Fatal(err)
			}
			same(t, to, []byte("new"))
		} else {
			if !errors.Is(err, fs.ErrExist) {
				t.Fatal(err)
			}
			same(t, from, []byte("new"))
		}
	}
}

func TestASlowLimitIsNotTakenForASilentServer(t *testing.T) {
	o := &origin{data: random(256<<10, 15), ranges: true}
	link, dir := setup(t, o)
	b := &Bucket{}
	b.SetRate(256 << 10)
	k := NewTask(File{URL: link, Dir: dir}, NewClient(), b, Tuning{Parts: 1, Stall: 60 * time.Millisecond, Backoff: time.Millisecond, Tries: 1}, func() {})
	if err := k.Run(context.Background()); err != nil {
		t.Fatal(err)
	}
}

func TestANewSpeedLimitWakesTheOneWaiting(t *testing.T) {
	b := &Bucket{}
	b.SetRate(1)
	if err := b.Wait(context.Background(), 60); err != nil {
		t.Fatal(err)
	}
	begun := time.Now()
	time.AfterFunc(50*time.Millisecond, func() { b.SetRate(0) })
	if err := b.Wait(context.Background(), 60); err != nil {
		t.Fatal(err)
	}
	if took := time.Since(begun); took > 5*time.Second {
		t.Fatal(took)
	}
}
