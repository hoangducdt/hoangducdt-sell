package fetch

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type crowd struct {
	origin
	mu     sync.Mutex
	now    map[string]bool
	lines  map[string]bool
	most   int
	allow  int
	no     int
	after  time.Duration
	first  time.Time
	early  int
	slowly atomic.Int64
	proto  string
	lazy   string
}

func (c *crowd) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	span := r.Header.Get("Range")
	c.mu.Lock()
	if c.now == nil {
		c.now, c.lines = map[string]bool{}, map[string]bool{}
	}
	if since := time.Since(c.first); !c.first.IsZero() && since > c.after/20 && since < c.after*9/10 {
		c.early++
	}
	if c.allow > 0 && len(c.now) >= c.allow {
		if c.after > 0 {
			if c.first.IsZero() {
				c.first = time.Now()
			}
			w.Header().Set("Retry-After", strconv.Itoa(int(c.after/time.Second)))
		}
		c.mu.Unlock()
		w.WriteHeader(max(c.no, http.StatusForbidden))
		return
	}
	id := r.RemoteAddr + span
	c.proto = r.Proto
	c.now[id], c.lines[r.RemoteAddr] = true, true
	c.most = max(c.most, len(c.now))
	lazy := c.lazy != "" && strings.HasPrefix(span, c.lazy)
	c.mu.Unlock()
	defer func() { c.mu.Lock(); delete(c.now, id); c.mu.Unlock() }()
	if lazy {
		w = &drip{w, &c.slowly}
	}
	c.origin.ServeHTTP(w, r)
}

type drip struct {
	http.ResponseWriter
	sent *atomic.Int64
}

func (d *drip) Flush() { d.ResponseWriter.(http.Flusher).Flush() }
func (d *drip) Write(b []byte) (int, error) {
	time.Sleep(20 * time.Millisecond)
	n, err := d.ResponseWriter.Write(b)
	d.sent.Add(int64(n))
	d.Flush()
	return n, err
}

func overHTTP2(t *testing.T, parts int) *crowd {
	t.Helper()
	c := &crowd{origin: origin{data: random(4<<20, 31), ranges: true, etag: `"a"`, slow: time.Millisecond}}
	s := httptest.NewUnstartedServer(c)
	s.EnableHTTP2 = true
	s.Config.ErrorLog = log.New(io.Discard, "", 0)
	s.StartTLS()
	t.Cleanup(s.Close)
	if res, err := http.Get(s.URL); err == nil {
		res.Body.Close()
	}
	client, dir := NewClient(), t.TempDir()
	l := client.Transport.(*lanes)
	for _, tr := range []*http.Transport{l.one.(*http.Transport), l.many.(*http.Transport)} {
		if tr.TLSClientConfig == nil {
			tr.TLSClientConfig = &tls.Config{}
		}
		tr.TLSClientConfig.RootCAs = s.Client().Transport.(*http.Transport).TLSClientConfig.RootCAs
	}
	tune := quick
	tune.Parts = parts
	if err := NewTask(File{URL: s.URL + "/tep.bin", Dir: dir}, client, &Bucket{}, tune, func() {}).Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	same(t, filepath.Join(dir, "tep.bin"), c.data)
	return c
}

func TestEveryPartHasALineOfItsOwnEvenOverHTTP2(t *testing.T) {
	if c := overHTTP2(t, 4); len(c.lines) < 4 || c.proto != "HTTP/1.1" {
		t.Fatalf("4 parts shared %d connections over %s", len(c.lines), c.proto)
	}
	if c := overHTTP2(t, 1); c.proto != "HTTP/2.0" {
		t.Fatalf("one line went over %s", c.proto)
	}
}

type answers func(r *http.Request) (*http.Response, error)

func (a answers) RoundTrip(r *http.Request) (*http.Response, error) { return a(r) }

func TestAServerThatOnlySpeaksHTTP2IsStillServed(t *testing.T) {
	for _, how := range []answers{
		func(*http.Request) (*http.Response, error) {
			return nil, errors.New("remote error: tls: no application protocol")
		},
		func(*http.Request) (*http.Response, error) {
			return &http.Response{StatusCode: http.StatusUpgradeRequired, Body: http.NoBody}, nil
		},
	} {
		asked, served := 0, 0
		l := &lanes{one: answers(func(*http.Request) (*http.Response, error) {
			served++
			return &http.Response{StatusCode: 206, Body: http.NoBody}, nil
		}), many: answers(func(r *http.Request) (*http.Response, error) { asked++; return how(r) })}
		r, _ := http.NewRequestWithContext(apart(context.Background()), http.MethodGet, "https://a.test/x", nil)
		for range 3 {
			if res, err := l.RoundTrip(r); err != nil || res.StatusCode != 206 {
				t.Fatal(res, err)
			}
		}
		if asked != 1 || served != 3 {
			t.Fatalf("asked %d times over HTTP/1.1, served %d", asked, served)
		}
	}
}

func TestTheDetailTellsWhatEveryPartDoes(t *testing.T) {
	now := time.Now()
	old := func(rate float64) *meter { return &meter{began: now.Add(-time.Minute), mark: now, rate: rate} }
	k := task(File{URL: "https://a.test/x", ETag: `"a"`, Ranged: true, Size: 600, Parts: []Part{{0, 100, 100, 0, ""}, {100, 200, 150, 0, ""}, {200, 300, 210, 0, ""}, {400, 500, 410, 0, ""}, {500, 600, 500, 0, ""}, {300, 400, 320, 0, ""}}})
	k.busy = map[int]*meter{1: old(1000), 2: old(100), 3: {began: now.Add(-time.Minute), mark: now, rate: 900, waits: true}, 5: {began: now, mark: now, rate: 800, split: true}}
	d := k.Detail()
	var got []string
	for _, p := range d.Parts {
		got = append(got, fmt.Sprintf("%d %s %v", p.From, p.State, p.Rate > 0))
	}
	if d.Lines != 3 || strings.Join(got, ",") != "0 done false,100 run true,200 slow true,300 new true,400 wait false,500 idle false" {
		t.Fatalf("%d lines, %v", d.Lines, got)
	}
}

func TestTheDetailTellsWhyThereIsOneLine(t *testing.T) {
	big := []Part{{To: 1 << 30}}
	for why, f := range map[string]File{
		"ftp":    {URL: "ftp://a.test/x", Ranged: true, ETag: `"a"`, Size: 1 << 30, Parts: big},
		"server": {URL: "https://a.test/x", Size: 1 << 30, Parts: big},
		"small":  {URL: "https://a.test/x", Ranged: true, ETag: `"a"`, Size: 1 << 20, Parts: []Part{{To: 1 << 20}}},
		"one":    {URL: "https://a.test/x", Ranged: true, ETag: `"a"`, Size: 1 << 30, Parts: big},
	} {
		if got := Still(f, 1).Why; got != why {
			t.Errorf("%s: says %q", why, got)
		}
	}
}

func TestTheSpeedOfAPartFallsWhenItStops(t *testing.T) {
	now := time.Now()
	m := &meter{began: now, mark: now}
	for i := range 10 {
		m.add(1000, now.Add(time.Duration(i+1)*100*time.Millisecond))
	}
	if v := m.speed(now.Add(time.Second)); v < 9000 || v > 11000 {
		t.Fatalf("10 kB in a second reads %d B/s", v)
	}
	if v := m.speed(now.Add(time.Minute)); v != 0 {
		t.Fatalf("quiet for a minute reads %d B/s", v)
	}
}

func TestALineThatIsDoneHelpsTheSlowestPart(t *testing.T) {
	c := &crowd{origin: origin{data: random(8<<20, 32), ranges: true, etag: `"a"`}, lazy: "bytes=6291456-"}
	link, dir := setupWith(t, c)
	began := time.Now()
	k := task(File{URL: link, Dir: dir})
	seen, over := make(chan int), make(chan struct{})
	go func() {
		n := 0
		for {
			n = max(n, k.Lines())
			select {
			case <-over:
				seen <- n
				return
			case <-time.After(time.Millisecond):
			}
		}
	}()
	if err := k.Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	close(over)
	if n := <-seen; n != 4 || k.Lines() != 0 {
		t.Fatalf("says %d lines while fetching, %d after", n, k.Lines())
	}
	same(t, filepath.Join(dir, "tep.bin"), c.data)
	if took := time.Since(began); took > 900*time.Millisecond {
		t.Fatalf("the slow part was left alone: %v", took)
	}
	if c.most > 4 {
		t.Fatalf("%d lines at once, 4 allowed", c.most)
	}
}

func TestAServerThatTakesFewerLinesStillGivesTheWholeFile(t *testing.T) {
	for _, allow := range []int{1, 2} {
		for _, no := range []int{http.StatusForbidden, http.StatusTooManyRequests, http.StatusServiceUnavailable} {
			c := &crowd{origin: origin{data: random(3<<20+5, 33), ranges: true, etag: `"a"`, slow: time.Millisecond}, allow: allow, no: no}
			link, dir := setupWith(t, c)
			if err := task(File{URL: link, Dir: dir}).Run(context.Background()); err != nil {
				t.Fatalf("%d allowed, then %d: %v", allow, no, err)
			}
			same(t, filepath.Join(dir, "tep.bin"), c.data)
		}
	}
}

func TestTheTimeTheServerAsksForIsGivenByEveryLine(t *testing.T) {
	c := &crowd{origin: origin{data: random(2<<20, 35), ranges: true, etag: `"a"`, slow: 10 * time.Millisecond}, allow: 1, no: http.StatusTooManyRequests, after: time.Second}
	link, dir := setupWith(t, c)
	if err := task(File{URL: link, Dir: dir}).Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	same(t, filepath.Join(dir, "tep.bin"), c.data)
	if c.first.IsZero() || c.early > 0 {
		t.Fatalf("%d requests came before the time was up (refused: %v)", c.early, !c.first.IsZero())
	}
}

func TestRetryAfterIsReadAsSecondsOrADate(t *testing.T) {
	now := time.Date(2027, 1, 1, 10, 0, 0, 0, time.UTC)
	for said, want := range map[string]time.Duration{"": 0, "7": 7 * time.Second, "600": 10 * time.Minute, "-3": 0, "x": 0, "999999": time.Hour,
		"Fri, 01 Jan 2027 10:05:00 GMT": 5 * time.Minute, "Fri, 01 Jan 2027 09:00:00 GMT": 0} {
		if got := retryAfter(said, now); got != want {
			t.Errorf("%q reads %v, want %v", said, got, want)
		}
	}
}

func TestASlowLineDoesNotKeepTheLastPartToItself(t *testing.T) {
	c := &crowd{origin: origin{data: random(16<<20, 36), ranges: true, etag: `"a"`}, lazy: "bytes=12582912-"}
	link, dir := setupWith(t, c)
	if err := NewTask(File{URL: link, Dir: dir}, NewClient(), &Bucket{}, Tuning{Parts: 4}, func() {}).Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	same(t, filepath.Join(dir, "tep.bin"), c.data)
	if n := c.slowly.Load(); n == 0 || n > 2<<20 {
		t.Fatalf("the slow line fetched %d KiB of its 4096 by itself", n>>10)
	}
}

func TestStoppedWhileHelpingThenResumed(t *testing.T) {
	c := &crowd{origin: origin{data: random(6<<20+9, 34), ranges: true, etag: `"a"`, slow: time.Millisecond}, lazy: "bytes=4718"}
	link, dir := setupWith(t, c)
	f := File{URL: link, Dir: dir}
	for range 40 {
		ctx, stop := context.WithTimeout(context.Background(), 60*time.Millisecond)
		k := task(f)
		err := k.Run(ctx)
		stop()
		f = k.File()
		if err == nil {
			break
		}
		var n int64
		for _, p := range f.Parts {
			if p.At < p.From || p.At > p.To {
				t.Fatalf("a part outside itself: %+v", f.Parts)
			}
			n += p.To - p.From
		}
		if len(f.Parts) > 0 && n != f.Size {
			t.Fatalf("parts cover %d of %d", n, f.Size)
		}
	}
	same(t, filepath.Join(dir, "tep.bin"), c.data)
}

func setupWith(t *testing.T, h http.Handler) (string, string) {
	t.Helper()
	s := httptest.NewServer(h)
	t.Cleanup(s.Close)
	return s.URL + "/tep.bin", t.TempDir()
}
