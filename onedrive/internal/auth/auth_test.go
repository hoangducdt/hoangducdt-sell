package auth

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/graphtest"
)

type clock struct {
	mu     sync.Mutex
	t      time.Time
	sleeps []time.Duration
}

func (c *clock) now() time.Time { c.mu.Lock(); defer c.mu.Unlock(); return c.t }
func (c *clock) advance(d time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.t = c.t.Add(d)
}
func (c *clock) sleep(ctx context.Context, d time.Duration) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.sleeps = append(c.sleeps, d)
	c.t = c.t.Add(d)
	return nil
}

func setup(t *testing.T) (*graphtest.Server, *Flow, Store, *clock) {
	t.Helper()
	srv := graphtest.New(t)
	clk := &clock{t: time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)}
	f := &Flow{ClientID: srv.ClientID, Authority: srv.AuthorityURL(), HTTP: srv.Client(), now: clk.now, Sleep: clk.sleep}
	st := Store{Path: filepath.Join(t.TempDir(), "state", "onedrive", "token.json")}
	return srv, f, st, clk
}

func TestDeviceLogin(t *testing.T) {
	srv, f, st, clk := setup(t)
	srv.PendingPolls, srv.SlowDownPolls = 2, 1
	src, err := NewSource(f, st)
	if err != nil || !src.NeedLogin() {
		t.Fatalf("fresh: %v, need login %v", err, src.NeedLogin())
	}
	if _, err := src.Token(context.Background()); !errors.Is(err, ErrNeedLogin) {
		t.Fatalf("Token before login: %v", err)
	}
	var shown *DeviceCode
	if err := src.Login(context.Background(), func(dc *DeviceCode) { shown = dc }); err != nil {
		t.Fatal(err)
	}
	if shown == nil || shown.UserCode != srv.UserCode || !strings.Contains(shown.Message, srv.UserCode) {
		t.Fatalf("shown %+v", shown)
	}
	want := []time.Duration{5 * time.Second, 5 * time.Second, 5 * time.Second, 10 * time.Second}
	if len(clk.sleeps) != 4 || clk.sleeps[3] != want[3] || clk.sleeps[0] != want[0] {
		t.Fatalf("polled after %v, want %v (slow_down adds 5s)", clk.sleeps, want)
	}
	if src.NeedLogin() {
		t.Fatal("still needs login")
	}
	if tok, err := src.Token(context.Background()); err != nil || tok == "" {
		t.Fatalf("Token after login: %q %v", tok, err)
	}
	// saved 0600 in a 0700 directory, nothing left over
	fi, err := os.Stat(st.Path)
	if err != nil || fi.Mode().Perm() != 0o600 {
		t.Fatalf("token file %v %v", fi, err)
	}
	if di, _ := os.Stat(filepath.Dir(st.Path)); di.Mode().Perm() != 0o700 {
		t.Fatalf("state dir %v", di.Mode())
	}
	if ents, _ := os.ReadDir(filepath.Dir(st.Path)); len(ents) != 1 {
		t.Fatalf("leftovers: %v", ents)
	}
	// the device-code request asked for the consumers scopes, offline_access included
	dcReq := srv.Requests()[0]
	q, _ := url.ParseQuery(dcReq.Body)
	if dcReq.Path != "/consumers/oauth2/v2.0/devicecode" || !strings.Contains(q.Get("scope"), "offline_access") || q.Get("client_id") != srv.ClientID {
		t.Fatalf("device code request %+v", dcReq)
	}
}

func TestDeviceLoginDeclinedExpiredUnknownClient(t *testing.T) {
	srv, f, st, _ := setup(t)
	srv.Decline = true
	src, _ := NewSource(f, st)
	if err := src.Login(context.Background(), func(*DeviceCode) {}); !errors.Is(err, ErrDeclined) {
		t.Fatalf("declined: %v", err)
	}

	srv2, f2, st2, clk2 := setup(t)
	srv2.PendingPolls = 1 << 30
	f2.Sleep = func(ctx context.Context, d time.Duration) error { clk2.advance(time.Minute); return nil }
	src2, _ := NewSource(f2, st2)
	if err := src2.Login(context.Background(), func(*DeviceCode) {}); !errors.Is(err, ErrExpired) {
		t.Fatalf("expired: %v", err)
	}
	if n := srv2.Count("POST /consumers/oauth2/v2.0/token"); n < 10 || n > 16 {
		t.Fatalf("%d polls in 15 minutes at 1/min", n)
	}

	_, f3, st3, _ := setup(t)
	f3.ClientID = "00000000-0000-0000-0000-00000000dead"
	src3, _ := NewSource(f3, st3)
	err := src3.Login(context.Background(), func(*DeviceCode) { t.Fatal("no code for an unknown client") })
	var ae *graph.APIError
	if !errors.As(err, &ae) || ae.Code != "unauthorized_client" {
		t.Fatalf("unknown client: %v", err)
	}
}

// logged in with a token that has already expired
func loggedIn(t *testing.T, srv *graphtest.Server, f *Flow, st Store) (*Source, string) {
	t.Helper()
	a, r := srv.Issue()
	if err := st.Save(&Token{AccessToken: a, RefreshToken: r, Expiry: f.now().Add(-time.Minute)}); err != nil {
		t.Fatal(err)
	}
	src, err := NewSource(f, st)
	if err != nil {
		t.Fatal(err)
	}
	return src, r
}

func TestRefreshOneAtATimeAndRotated(t *testing.T) {
	srv, f, st, _ := setup(t)
	src, oldRefresh := loggedIn(t, srv, f, st)
	var wg sync.WaitGroup
	toks := make([]string, 20)
	for i := range toks {
		wg.Add(1)
		go func() {
			defer wg.Done()
			tok, err := src.Token(context.Background())
			if err != nil {
				t.Error(err)
			}
			toks[i] = tok
		}()
	}
	wg.Wait()
	if n := srv.Refreshes(); n != 1 {
		t.Fatalf("%d refreshes for 20 callers, want 1", n)
	}
	for _, tok := range toks {
		if tok != toks[0] {
			t.Fatalf("callers got different tokens: %v", toks)
		}
	}
	saved, err := st.Load()
	if err != nil || saved.RefreshToken == oldRefresh || saved.AccessToken != toks[0] {
		t.Fatalf("saved %+v %v: want the rotated refresh token", saved, err)
	}
	// the valid token is reused without asking again
	if _, err := src.Token(context.Background()); err != nil || srv.Refreshes() != 1 {
		t.Fatal("a fresh token must not be refreshed again")
	}
}

func TestRefreshNotRotatedKeepsOld(t *testing.T) {
	srv, f, st, _ := setup(t)
	srv.KeepRefresh = true
	src, oldRefresh := loggedIn(t, srv, f, st)
	if _, err := src.Token(context.Background()); err != nil {
		t.Fatal(err)
	}
	if saved, _ := st.Load(); saved.RefreshToken != oldRefresh {
		t.Fatalf("saved refresh %q, want the old %q kept", saved.RefreshToken, oldRefresh)
	}
}

func TestRefreshRefusedNeedsLogin(t *testing.T) {
	srv, f, st, _ := setup(t)
	src, r := loggedIn(t, srv, f, st)
	srv.RevokeRefresh(r)
	if _, err := src.Token(context.Background()); !errors.Is(err, ErrNeedLogin) {
		t.Fatalf("revoked: %v", err)
	}
	if !src.NeedLogin() {
		t.Fatal("NeedLogin false after invalid_grant")
	}
	before := len(srv.Requests())
	if _, err := src.Token(context.Background()); !errors.Is(err, ErrNeedLogin) || len(srv.Requests()) != before {
		t.Fatal("once refused, no more refresh attempts until a login")
	}
	if _, err := st.Load(); err != nil {
		t.Fatal("the saved login is kept (the user may fix the account and sign in again)")
	}
}

func TestRefreshOfflineKeepsLogin(t *testing.T) {
	srv, f, st, _ := setup(t)
	src, _ := loggedIn(t, srv, f, st)
	srv.Close()
	_, err := src.Token(context.Background())
	if !graph.IsOffline(err) || errors.Is(err, ErrNeedLogin) || src.NeedLogin() {
		t.Fatalf("offline refresh: %v (need login %v)", err, src.NeedLogin())
	}
}

func TestRefreshServerErrorKeepsLogin(t *testing.T) {
	srv, f, st, _ := setup(t)
	srv.Script("POST /consumers/oauth2/v2.0/token", graphtest.Response{Status: 503})
	src, _ := loggedIn(t, srv, f, st)
	_, err := src.Token(context.Background())
	if graph.StatusOf(err) != 503 || src.NeedLogin() {
		t.Fatalf("503: %v", err)
	}
}

func TestCallerGivingUpDoesNotCancelRefresh(t *testing.T) {
	srv, f, st, _ := setup(t)
	release := make(chan struct{})
	var once sync.Once
	srv.Handle("POST /consumers/oauth2/v2.0/token", func(w http.ResponseWriter, r *http.Request) {
		<-release
		w.WriteHeader(http.StatusTeapot) // any answer; the point is the waiting
	})
	src, _ := loggedIn(t, srv, f, st)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := src.Token(ctx); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancelled caller: %v", err)
	}
	done := make(chan error, 1)
	go func() { _, err := src.Token(context.Background()); done <- err }()
	once.Do(func() { close(release) })
	if err := <-done; graph.StatusOf(err) != http.StatusTeapot {
		t.Fatalf("second caller shares the refresh still running: %v", err)
	}
	if n := srv.Count("POST /consumers/oauth2/v2.0/token"); n != 1 {
		t.Fatalf("%d refresh requests, want 1", n)
	}
}

func TestInvalidateOnlyCurrentToken(t *testing.T) {
	srv, f, st, _ := setup(t)
	a, r := srv.Issue()
	_ = st.Save(&Token{AccessToken: a, RefreshToken: r, Expiry: f.now().Add(time.Hour)})
	src, _ := NewSource(f, st)
	src.Invalidate("some-older-token")
	if tok, _ := src.Token(context.Background()); tok != a || srv.Refreshes() != 0 {
		t.Fatal("invalidating a token no longer in use must not refresh")
	}
	src.Invalidate(a)
	if tok, _ := src.Token(context.Background()); tok == a || srv.Refreshes() != 1 {
		t.Fatal("invalidating the current token refreshes it")
	}
}

func TestGraphClientRefreshesOn401(t *testing.T) {
	srv, f, st, _ := setup(t)
	a, r := srv.Issue()
	_ = st.Save(&Token{AccessToken: a, RefreshToken: r, Expiry: f.now().Add(time.Hour)})
	src, _ := NewSource(f, st)
	srv.ExpireAccess(a) // the server stopped taking it early
	c := graph.New(graph.Options{BaseURL: srv.GraphURL(), Token: src, HTTPClient: srv.Client()})
	var d struct{ DriveType string }
	if err := c.GetJSON(context.Background(), "/me/drive", &d); err != nil || d.DriveType != "personal" {
		t.Fatalf("%+v %v", d, err)
	}
	if srv.Refreshes() != 1 || srv.Count("GET /v1.0/me/drive") != 2 {
		t.Fatalf("refreshes %d, drive requests %d", srv.Refreshes(), srv.Count("GET /v1.0/me/drive"))
	}
}

func TestStore(t *testing.T) {
	st := Store{Path: filepath.Join(t.TempDir(), "token.json")}
	if _, err := st.Load(); !errors.Is(err, ErrNeedLogin) {
		t.Fatalf("missing: %v", err)
	}
	exp := time.Date(2026, 5, 6, 7, 8, 9, 0, time.UTC)
	if err := st.Save(&Token{AccessToken: "a1", RefreshToken: "r1", Expiry: exp}); err != nil {
		t.Fatal(err)
	}
	if err := st.Save(&Token{AccessToken: "a2", RefreshToken: "r2", Expiry: exp}); err != nil {
		t.Fatal(err)
	}
	got, err := st.Load()
	if err != nil || got.AccessToken != "a2" || got.RefreshToken != "r2" || !got.Expiry.Equal(exp) {
		t.Fatalf("%+v %v", got, err)
	}
	_ = os.Chmod(st.Path, 0o644)
	if _, err := st.Load(); err != nil {
		t.Fatal(err)
	}
	if fi, _ := os.Stat(st.Path); fi.Mode().Perm() != 0o600 {
		t.Fatalf("a token readable by others is tightened back: %v", fi.Mode())
	}
	_ = os.WriteFile(st.Path, []byte(`{"access_token":"a"}`), 0o600)
	if _, err := st.Load(); !errors.Is(err, ErrNeedLogin) {
		t.Fatalf("no refresh token: %v", err)
	}
	_ = os.WriteFile(st.Path, []byte(`{`), 0o600)
	if _, err := st.Load(); err == nil || errors.Is(err, ErrNeedLogin) {
		t.Fatalf("broken file: %v", err)
	}
	if err := st.Delete(); err != nil {
		t.Fatal(err)
	}
	if err := st.Delete(); err != nil {
		t.Fatal("deleting twice is fine")
	}
}
