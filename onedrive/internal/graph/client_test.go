package graph

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"sell-onedrive/internal/graphtest"
	"sell-onedrive/internal/remote"
)

// fakeClock: sleeping advances it instantly and records how long.
type fakeClock struct {
	mu     sync.Mutex
	t      time.Time
	sleeps []time.Duration
}

func (c *fakeClock) now() time.Time { c.mu.Lock(); defer c.mu.Unlock(); return c.t }
func (c *fakeClock) sleep(ctx context.Context, d time.Duration) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.sleeps = append(c.sleeps, d)
	c.t = c.t.Add(d)
	return nil
}
func (c *fakeClock) slept() []time.Duration {
	c.mu.Lock()
	defer c.mu.Unlock()
	return append([]time.Duration(nil), c.sleeps...)
}

type staticToken struct {
	mu          sync.Mutex
	toks        []string // handed out in order, the last one repeats
	invalidated []string
}

func (s *staticToken) Token(context.Context) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.toks[0], nil
}
func (s *staticToken) Invalidate(tok string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.invalidated = append(s.invalidated, tok)
	if len(s.toks) > 1 && s.toks[0] == tok {
		s.toks = s.toks[1:]
	}
}

func newClient(t *testing.T, srv *graphtest.Server, o Options) (*Client, *fakeClock) {
	t.Helper()
	clk := &fakeClock{t: time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)}
	o.BaseURL = srv.GraphURL()
	o.sleep, o.now = clk.sleep, clk.now
	if o.rand == nil {
		o.rand = func() float64 { return 1 } // top of the jitter range: deterministic
	}
	return New(o), clk
}

func get(t *testing.T, c *Client, path string) (string, error) {
	t.Helper()
	resp, err := c.Do(context.Background(), &Request{URL: path})
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return string(b), nil
}

func TestRetryAfterSeconds429(t *testing.T) {
	srv := graphtest.New(t)
	srv.Script("GET /v1.0/x",
		graphtest.Response{Status: 429, Header: map[string]string{"Retry-After": "120"}, Body: `{"error":{"code":"activityLimitReached","message":"slow down"}}`},
		graphtest.Response{Status: 200, Body: "ok"})
	c, clk := newClient(t, srv, Options{})
	body, err := get(t, c, "/x")
	if err != nil || body != "ok" {
		t.Fatalf("got %q, %v", body, err)
	}
	if s := clk.slept(); len(s) != 1 || s[0] != 120*time.Second {
		t.Fatalf("slept %v, want exactly the Retry-After 2m0s", s)
	}
}

func TestRetryAfterHoldsBackEveryRequest(t *testing.T) {
	srv := graphtest.New(t)
	srv.Script("GET /v1.0/b", graphtest.Response{Status: 200, Body: "b"})
	c, clk := newClient(t, srv, Options{})
	c.throttle(30 * time.Second) // as if another request had just been told Retry-After: 30
	if _, err := get(t, c, "/b"); err != nil {
		t.Fatal(err)
	}
	if s := clk.slept(); len(s) != 1 || s[0] != 30*time.Second {
		t.Fatalf("/b slept %v, want the shared 30s hold", s)
	}
}

func TestRetryAfterHTTPDate503(t *testing.T) {
	srv := graphtest.New(t)
	c, clk := newClient(t, srv, Options{})
	when := clk.now().Add(45 * time.Second).Format(http.TimeFormat)
	srv.Script("GET /v1.0/x",
		graphtest.Response{Status: 503, Header: map[string]string{"Retry-After": when}},
		graphtest.Response{Status: 200, Body: "ok"})
	if _, err := get(t, c, "/x"); err != nil {
		t.Fatal(err)
	}
	if s := clk.slept(); len(s) != 1 || s[0] != 45*time.Second {
		t.Fatalf("slept %v, want 45s from the HTTP date", s)
	}
}

func TestRetryAfterCapped(t *testing.T) {
	srv := graphtest.New(t)
	srv.Script("GET /v1.0/x",
		graphtest.Response{Status: 429, Header: map[string]string{"Retry-After": "86400"}},
		graphtest.Response{Status: 200})
	c, clk := newClient(t, srv, Options{MaxRetryAfter: 5 * time.Minute})
	if _, err := get(t, c, "/x"); err != nil {
		t.Fatal(err)
	}
	if s := clk.slept(); len(s) != 1 || s[0] != 5*time.Minute {
		t.Fatalf("slept %v, want the 5m cap", s)
	}
}

func TestBackoffGrowsCappedWithJitter(t *testing.T) {
	srv := graphtest.New(t)
	for range 5 {
		srv.Script("GET /v1.0/x", graphtest.Response{Status: 500})
	}
	srv.Script("GET /v1.0/x", graphtest.Response{Status: 200})
	c, clk := newClient(t, srv, Options{BaseDelay: time.Second, MaxDelay: 5 * time.Second})
	if _, err := get(t, c, "/x"); err != nil {
		t.Fatal(err)
	}
	want := []time.Duration{time.Second, 2 * time.Second, 4 * time.Second, 5 * time.Second, 5 * time.Second}
	if s := clk.slept(); len(s) != len(want) || s[0] != want[0] || s[2] != want[2] || s[3] != want[3] || s[4] != want[4] {
		t.Fatalf("slept %v, want %v", s, want)
	}
	// jitter: the low end of the range is half the step
	c.o.rand = func() float64 { return 0 }
	if d := c.backoff(2); d != 2*time.Second {
		t.Fatalf("backoff(2) with rand 0 = %v, want 2s (half of 4s)", d)
	}
	if d := c.backoff(1000); d < 2500*time.Millisecond || d > 5*time.Second {
		t.Fatalf("backoff(1000) = %v: the cap must hold for huge attempts", d)
	}
}

func TestGivesUpAfterMaxRetries(t *testing.T) {
	srv := graphtest.New(t)
	srv.Handle("GET /v1.0/x", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(502)
	})
	c, _ := newClient(t, srv, Options{MaxRetries: 3})
	_, err := get(t, c, "/x")
	if !IsServer(err) || IsOffline(err) || StatusOf(err) != 502 {
		t.Fatalf("err = %v: want a server error 502, not offline", err)
	}
	if n := srv.Count("GET /v1.0/x"); n != 4 {
		t.Fatalf("%d tries, want 1 + 3 retries", n)
	}
}

func TestClientErrorNotRetried(t *testing.T) {
	srv := graphtest.New(t)
	c, clk := newClient(t, srv, Options{})
	_, err := get(t, c, "/me/drive/items/nope")
	var ae *APIError
	if !errors.As(err, &ae) || ae.Status != 404 || ae.Code != "itemNotFound" {
		t.Fatalf("err = %v", err)
	}
	if IsServer(err) || IsOffline(err) || len(clk.slept()) != 0 || srv.Count("GET /v1.0/me/drive/items/nope") != 1 {
		t.Fatal("a 404 is answered once, without waiting")
	}
}

type failingTransport struct {
	mu sync.Mutex
	n  int
}

func (f *failingTransport) RoundTrip(*http.Request) (*http.Response, error) {
	f.mu.Lock()
	f.n++
	f.mu.Unlock()
	return nil, errors.New("dial tcp: connect: network is unreachable")
}

func TestOfflineIsNotAServerError(t *testing.T) {
	srv := graphtest.New(t)
	ft := &failingTransport{}
	c, clk := newClient(t, srv, Options{NetRetries: 2, HTTPClient: &http.Client{Transport: ft}})
	_, err := get(t, c, "/x")
	if !IsOffline(err) || IsServer(err) || StatusOf(err) != 0 {
		t.Fatalf("err = %v: want offline", err)
	}
	if ft.n != 3 || len(clk.slept()) != 2 {
		t.Fatalf("%d tries, %d waits: want 1 + 2 network retries", ft.n, len(clk.slept()))
	}
	c2, _ := newClient(t, srv, Options{NetRetries: -1, HTTPClient: &http.Client{Transport: ft}})
	ft.n = 0
	if _, err := get(t, c2, "/x"); !IsOffline(err) || ft.n != 1 {
		t.Fatalf("NetRetries -1: %d tries (%v), want 1", ft.n, err)
	}
}

func TestCancelledIsNeitherOfflineNorServer(t *testing.T) {
	srv := graphtest.New(t)
	srv.Handle("GET /v1.0/x", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(503) })
	c, _ := newClient(t, srv, Options{})
	ctx, cancel := context.WithCancel(context.Background())
	c.o.sleep = func(context.Context, time.Duration) error { cancel(); return context.Canceled }
	_, err := c.Do(ctx, &Request{URL: "/x"})
	if !IsCanceled(err) || IsOffline(err) || IsServer(err) {
		t.Fatalf("err = %v", err)
	}
}

func TestUnauthorizedRefreshesOnce(t *testing.T) {
	srv := graphtest.New(t)
	good, _ := srv.Issue()
	tok := &staticToken{toks: []string{"stale", good}}
	c, _ := newClient(t, srv, Options{Token: tok})
	if _, err := get(t, c, "/me/drive"); err != nil {
		t.Fatal(err)
	}
	if len(tok.invalidated) != 1 || tok.invalidated[0] != "stale" {
		t.Fatalf("invalidated %v, want [stale]", tok.invalidated)
	}
	// a token the server keeps refusing: one retry, then the 401 comes back
	bad := &staticToken{toks: []string{"bad"}}
	c2, _ := newClient(t, srv, Options{Token: bad})
	if _, err := get(t, c2, "/me/drive"); StatusOf(err) != 401 {
		t.Fatalf("err = %v, want 401", err)
	}
	if srv.Count("GET /v1.0/me/drive") != 4 {
		t.Fatalf("%d requests, want 2 + 2", srv.Count("GET /v1.0/me/drive"))
	}
}

func TestNoAuthSendsNoToken(t *testing.T) {
	srv := graphtest.New(t)
	srv.Script("PUT /upload/session", graphtest.Response{Status: 202})
	c, _ := newClient(t, srv, Options{Token: &staticToken{toks: []string{"secret"}}})
	resp, err := c.Do(context.Background(), &Request{Method: "PUT", URL: srv.URL + "/upload/session", NoAuth: true})
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if a := srv.Requests()[0].Auth; a != "" {
		t.Fatalf("pre-authenticated URL got Authorization %q", a)
	}
}

func TestBodyResentOnRetry(t *testing.T) {
	srv := graphtest.New(t)
	var mu sync.Mutex
	var bodies []string
	n := 0
	srv.Handle("POST /v1.0/x", func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		mu.Lock()
		bodies = append(bodies, string(b))
		n++
		first := n == 1
		mu.Unlock()
		if first {
			w.WriteHeader(503)
		}
	})
	c, _ := newClient(t, srv, Options{})
	resp, err := c.Do(context.Background(), &Request{Method: "POST", URL: "/x",
		Body: func() (io.Reader, error) { return strings.NewReader("payload"), nil }})
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if len(bodies) != 2 || bodies[0] != "payload" || bodies[1] != "payload" {
		t.Fatalf("bodies %q", bodies)
	}
}

func TestConcurrencyLimit(t *testing.T) {
	srv := graphtest.New(t)
	for range 12 {
		srv.Script("GET /v1.0/slow", graphtest.Response{Status: 200, Delay: 30 * time.Millisecond})
	}
	c, _ := newClient(t, srv, Options{MaxConcurrent: 3})
	var wg sync.WaitGroup
	for range 12 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := get(t, c, "/slow"); err != nil {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	if m := srv.MaxInflight(); m != 3 {
		t.Fatalf("max in flight %d, want 3", m)
	}
}

func TestSlotFreedOnlyWhenBodyClosed(t *testing.T) {
	srv := graphtest.New(t)
	srv.Handle("GET /v1.0/x", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("x")) })
	c, _ := newClient(t, srv, Options{MaxConcurrent: 1})
	resp, err := c.Do(context.Background(), &Request{URL: "/x"})
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	if _, err := c.Do(ctx, &Request{URL: "/x"}); !IsCanceled(err) {
		t.Fatalf("second request while the first body is open: %v, want to wait for the slot", err)
	}
	resp.Body.Close()
	resp.Body.Close() // twice is harmless
	if _, err := get(t, c, "/x"); err != nil {
		t.Fatalf("after close: %v", err)
	}
	// error answers free their slot by themselves
	if _, err := get(t, c, "/nope"); StatusOf(err) != 404 {
		t.Fatal(err)
	}
	if _, err := get(t, c, "/x"); err != nil {
		t.Fatalf("after a 404: %v", err)
	}
}

func TestParseRetryAfter(t *testing.T) {
	now := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	for _, c := range []struct {
		in   string
		want time.Duration
		ok   bool
	}{
		{"0", 0, true}, {" 7 ", 7 * time.Second, true}, {"", 0, false}, {"-3", 0, false}, {"soon", 0, false},
		{now.Add(time.Minute).Format(http.TimeFormat), time.Minute, true},
		{now.Add(-time.Minute).Format(http.TimeFormat), 0, true}, // a past date: now
		{"99999999999", 0, false},
	} {
		if got, ok := parseRetryAfter(c.in, now); got != c.want || ok != c.ok {
			t.Errorf("parseRetryAfter(%q) = %v %v, want %v %v", c.in, got, ok, c.want, c.ok)
		}
	}
}

func TestParseErrorShapes(t *testing.T) {
	if e := ParseError(400, []byte(`{"error":"invalid_grant","error_description":"revoked"}`)); e.Code != "invalid_grant" || e.Message != "revoked" {
		t.Fatalf("identity platform shape: %+v", e)
	}
	if e := ParseError(410, []byte(`{"error":{"code":"resyncRequired","message":"gone"}}`)); e.Code != "resyncRequired" || e.Status != 410 {
		t.Fatalf("graph shape: %+v", e)
	}
	if e := ParseError(502, []byte(`<html>bad gateway</html>`)); e.Code != "" || e.Status != 502 || !strings.Contains(e.Error(), "502") {
		t.Fatalf("not JSON: %+v", e)
	}
}

func TestHTTP11Option(t *testing.T) {
	var mu sync.Mutex
	var proto int
	srv := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		proto = r.ProtoMajor
		mu.Unlock()
	}))
	srv.EnableHTTP2 = true
	srv.StartTLS()
	defer srv.Close()
	for _, c := range []struct {
		http11 bool
		want   int
	}{{false, 2}, {true, 1}} {
		tr := NewTransport(c.http11, false)
		tr.TLSClientConfig = srv.Client().Transport.(*http.Transport).TLSClientConfig.Clone()
		cl := New(Options{BaseURL: srv.URL, HTTPClient: &http.Client{Transport: tr}})
		resp, err := cl.Do(context.Background(), &Request{URL: "/"})
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		tr.CloseIdleConnections()
		mu.Lock()
		got := proto
		mu.Unlock()
		if got != c.want {
			t.Errorf("HTTP11=%v: server saw HTTP/%d, want HTTP/%d", c.http11, got, c.want)
		}
	}
	if dialNetwork(true) != "tcp4" || dialNetwork(false) != "tcp" {
		t.Fatal("IPv4Only must dial tcp4")
	}
}

func TestGetJSON(t *testing.T) {
	srv := graphtest.New(t)
	good, _ := srv.Issue()
	c, _ := newClient(t, srv, Options{Token: &staticToken{toks: []string{good}}})
	var d struct {
		DriveType string `json:"driveType"`
		Quota     struct{ Total int64 }
	}
	if err := c.GetJSON(context.Background(), "/me/drive", &d); err != nil {
		t.Fatal(err)
	}
	if d.DriveType != "personal" || d.Quota.Total != 1<<40 {
		t.Fatalf("%+v", d)
	}
	if srv.Requests()[0].Auth != "Bearer "+good {
		t.Fatal("bearer token not sent")
	}
}

// 6.159.13: HTTP/2 checks a silent connection with a ping (a dead one held every request behind it)
func TestTransportPingsHTTP2(t *testing.T) {
	tr := NewTransport(false, false)
	if tr.HTTP2 == nil || tr.HTTP2.SendPingTimeout <= 0 || tr.HTTP2.PingTimeout <= 0 {
		t.Fatalf("no HTTP/2 health check: %+v", tr.HTTP2)
	}
}

// 6.159.13: a network error kept the request's URL whole — a download / upload URL carries its
// pre-authenticated token (tempauth=…), shown in the status, Settings and the log
func TestNetErrorHidesTheQuery(t *testing.T) {
	e := &NetError{Err: &url.Error{Op: "Get", URL: "https://my.example.com/personal/x/download.aspx?UniqueId=1&tempauth=SECRET", Err: errors.New("connection reset by peer")}}
	got := e.Error()
	if strings.Contains(got, "SECRET") || strings.Contains(got, "tempauth") {
		t.Fatalf("the token shows: %q", got)
	}
	if !strings.Contains(got, "my.example.com/personal/x/download.aspx") || !strings.Contains(got, "connection reset by peer") {
		t.Fatalf("too little left to tell what failed: %q", got)
	}
}

// audit 6.160.8 P5-3: Google says "slow down" with a 403 and no Retry-After; that call backed off alone while
// the others went on (one shared quota for every user of the project's application). Held back for all.
func TestLimitedHoldsBackEveryRequest(t *testing.T) {
	srv := graphtest.New(t)
	srv.Script("GET /v1.0/a",
		graphtest.Response{Status: 403, Body: `{"error":{"code":"rateLimitExceeded","message":"slow down"}}`},
		graphtest.Response{Status: 200, Body: "a"})
	srv.Script("GET /v1.0/b", graphtest.Response{Status: 200, Body: "b"})
	c, clk := newClient(t, srv, Options{BaseDelay: time.Second, MaxDelay: time.Minute,
		Limited: func(e *APIError) bool { return e.Status == 403 && e.Code == "rateLimitExceeded" }})
	if _, err := get(t, c, "/a"); err != nil {
		t.Fatal(err)
	}
	before := len(clk.slept())
	c.mu.Lock()
	held := c.notBefore.After(clk.now().Add(-time.Nanosecond))
	c.mu.Unlock()
	if !held || before == 0 {
		t.Fatalf("held %v, slept %v: the others not held back", held, clk.slept())
	}
}

// An empty file is sent with a body that says its size (Content-Length: 0): the upload speed limit wraps every
// body, and an empty one went chunked — Graph refuses it (400 "size of the provided stream is not known"), so an
// emptied file kept its old contents in the cloud and a new empty one never got there (audit 6.160.8 F3).
func TestPutEmptySendsContentLength(t *testing.T) {
	srv := graphtest.New(t)
	d := srv.NewDrive("abc")
	old := d.AddFile(d.RootID, "a.txt", "old contents")
	c, _ := newClient(t, srv, Options{})
	ctx := context.Background()
	if _, err := c.PutEmpty(ctx, remote.Target{Item: remote.Ref{DriveID: d.ID, ID: old}}); err != nil {
		t.Fatalf("emptying a file: %v", err)
	}
	if got, _ := d.Content(old); got != "" {
		t.Fatalf("the cloud kept %q", got)
	}
	it, err := c.PutEmpty(ctx, remote.Target{Parent: remote.Ref{DriveID: d.ID, ID: d.RootID}, Name: "new-empty.txt"})
	if err != nil {
		t.Fatalf("a new empty file: %v", err)
	}
	id, ok := d.Lookup("new-empty.txt")
	if got, _ := d.Content(id); !ok || got != "" || it == nil {
		t.Fatalf("new empty file: found %v, %q", ok, got)
	}
}
