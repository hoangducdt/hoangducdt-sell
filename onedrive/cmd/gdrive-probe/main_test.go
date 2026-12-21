package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"sell-onedrive/internal/auth"
	"sell-onedrive/internal/graph"
)

// fake is Google: the token endpoint checks PKCE, Drive checks the access token.
type fake struct {
	t         *testing.T
	challenge string
	redirect  string
	scope     string // granted
	revoked   bool
	limited   bool
}

func (f *fake) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	fail := func(code int, body string) { w.WriteHeader(code); fmt.Fprint(w, body) }
	if r.URL.Path == "/token" {
		if r.PostFormValue("client_id") != "id" || r.PostFormValue("client_secret") != "s3cret" {
			fail(401, `{"error":"invalid_client","error_description":"x"}`)
			return
		}
		switch r.PostFormValue("grant_type") {
		case "authorization_code":
			sum := sha256.Sum256([]byte(r.PostFormValue("code_verifier")))
			if n := len(r.PostFormValue("code_verifier")); n < 43 || n > 128 {
				f.t.Errorf("code_verifier has %d characters", n)
			}
			if r.PostFormValue("code") != "c0de" || r.PostFormValue("redirect_uri") != f.redirect ||
				base64.RawURLEncoding.EncodeToString(sum[:]) != f.challenge {
				fail(400, `{"error":"invalid_grant","error_description":"bad code"}`)
				return
			}
			fmt.Fprintf(w, `{"access_token":"at1","refresh_token":"rt","expires_in":3599,"scope":%q}`, f.scope)
		case "refresh_token":
			if f.revoked || r.PostFormValue("refresh_token") != "rt" {
				fail(400, `{"error":"invalid_grant","error_description":"Token has been expired or revoked."}`)
				return
			}
			fmt.Fprintf(w, `{"access_token":"at2","expires_in":3599,"scope":%q}`, f.scope)
		}
		return
	}
	if r.Method != http.MethodGet {
		f.t.Errorf("the probe must only read: %s %s", r.Method, r.URL.Path)
	}
	if r.Header.Get("Authorization") != "Bearer at2" {
		fail(401, `{"error":{"code":401,"message":"Invalid Credentials","errors":[{"reason":"authError"}]}}`)
		return
	}
	switch r.URL.Path {
	case "/about":
		if r.FormValue("fields") == "" {
			fail(400, `{"error":{"code":400,"message":"fields","errors":[{"reason":"required"}]}}`)
			return
		}
		fmt.Fprint(w, `{"storageQuota":{"limit":"16106127360","usage":"9","usageInDrive":"5"}}`)
	case "/changes/startPageToken":
		fmt.Fprint(w, `{"startPageToken":"42"}`)
	case "/changes":
		if f.limited {
			fail(403, `{"error":{"code":403,"message":"Rate Limit Exceeded","errors":[{"domain":"usageLimits","reason":"rateLimitExceeded"}]}}`)
			return
		}
		if r.FormValue("pageToken") != "42" {
			f.t.Errorf("pageToken = %q", r.FormValue("pageToken"))
		}
		fmt.Fprint(w, `{"changes":[],"newStartPageToken":"43"}`)
	case "/files":
		fmt.Fprint(w, `{"files":[
			{"name":"private.txt","mimeType":"text/plain","md5Checksum":"aa","parents":["root"]},
			{"name":"private.txt","mimeType":"text/plain","md5Checksum":"bb","parents":["root"]},
			{"name":"private.txt","mimeType":"text/plain","md5Checksum":"bb","parents":["d"]},
			{"name":"d","mimeType":"application/vnd.google-apps.folder","parents":["root"]},
			{"name":"doc","mimeType":"application/vnd.google-apps.document","parents":["root"]},
			{"name":"link","mimeType":"application/vnd.google-apps.shortcut","parents":["root"]}]}`)
	default:
		fail(404, `{}`)
	}
}

type setup struct {
	f     *fake
	g     *google
	store auth.Store
	file  string // the client's JSON
}

func newSetup(t *testing.T) *setup {
	f := &fake{t: t, scope: auth.DriveScope}
	srv := httptest.NewServer(f)
	t.Cleanup(srv.Close)
	dir := t.TempDir()
	file := filepath.Join(dir, "client.json")
	if err := os.WriteFile(file, []byte(`{"installed":{"client_id":"id","client_secret":"s3cret"}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	return &setup{f: f, file: file, store: auth.Store{Path: filepath.Join(dir, "state/token.json")},
		g: &google{auth: auth.Google{AuthURL: "https://accounts.invalid/auth", TokenURL: srv.URL + "/token", HTTP: srv.Client()}, driveURL: srv.URL, http: srv.Client()}}
}

// browser answers the consent page: reply changes the query sent back.
func (s *setup) browser(t *testing.T, reply func(redirect string, q url.Values)) func(string) {
	return func(page string) {
		u, err := url.Parse(page)
		if err != nil {
			t.Fatal(err)
		}
		q := u.Query()
		if q.Get("scope") != auth.DriveScope || q.Get("code_challenge_method") != "S256" || q.Get("response_type") != "code" ||
			!strings.HasPrefix(q.Get("redirect_uri"), "http://127.0.0.1:") {
			t.Errorf("consent page asked with %v", q)
		}
		s.f.challenge, s.f.redirect = q.Get("code_challenge"), q.Get("redirect_uri")
		go reply(q.Get("redirect_uri"), url.Values{"state": {q.Get("state")}})
	}
}

func visit(t *testing.T, redirect string, q url.Values) int {
	resp, err := http.Get(redirect + "/?" + q.Encode())
	if err != nil {
		t.Error(err)
		return 0
	}
	resp.Body.Close()
	return resp.StatusCode
}

func (s *setup) run(t *testing.T, cmd string, open func(string)) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	var out bytes.Buffer
	err := run(ctx, []string{cmd, s.file}, s.g, s.store, open, &out)
	return out.String(), err
}

func accept(t *testing.T) func(string, url.Values) {
	return func(redirect string, q url.Values) { q.Set("code", "c0de"); visit(t, redirect, q) }
}

func TestLoginThenCheck(t *testing.T) {
	s := newSetup(t)
	out, err := s.run(t, "login", s.browser(t, accept(t)))
	if err != nil {
		t.Fatal(err)
	}
	var r report
	if err := json.Unmarshal([]byte(out), &r); err != nil {
		t.Fatal(err)
	}
	r.LoginAgeDays = 0
	want := report{QuotaLimit: 16106127360, QuotaInDrive: 5, NextToken: true, Files: 6, Folders: 1, WithMD5: 3,
		GoogleDocs: 1, Shortcuts: 1, SameName: 1}
	if r != want {
		t.Errorf("report = %+v\nwant     %+v", r, want)
	}
	if strings.Contains(out, "private") {
		t.Errorf("a file name was printed: %s", out)
	}
	if st, err := os.Stat(s.store.Path); err != nil || st.Mode().Perm() != 0o600 {
		t.Errorf("token file: %v %v", st, err)
	}

	// 8 days later: the age is the login's, whatever checks ran in between
	old := time.Now().Add(-8 * 24 * time.Hour)
	if err := os.Chtimes(s.store.Path, old, old); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		out, err = s.run(t, "check", nil)
		if err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal([]byte(out), &r); err != nil || r.LoginAgeDays < 7.9 || r.LoginAgeDays > 8.1 {
			t.Errorf("login age %v, %v", r.LoginAgeDays, err)
		}
	}
}

func TestForeignAnswerIgnored(t *testing.T) {
	s := newSetup(t)
	_, err := s.run(t, "login", s.browser(t, func(redirect string, q url.Values) {
		if c := visit(t, redirect, url.Values{"state": {"forged"}, "code": {"evil"}}); c != http.StatusBadRequest {
			t.Errorf("forged answer: HTTP %d", c)
		}
		accept(t)(redirect, q)
	}))
	if err != nil {
		t.Fatal(err)
	}
}

func TestLoginRefused(t *testing.T) {
	s := newSetup(t)
	_, err := s.run(t, "login", s.browser(t, func(redirect string, q url.Values) {
		q.Set("error", "access_denied")
		visit(t, redirect, q)
	}))
	if !errors.Is(err, auth.ErrDeclined) {
		t.Errorf("declined: %v", err)
	}
	s.f.scope = "openid"
	if _, err = s.run(t, "login", s.browser(t, accept(t))); !errors.Is(err, auth.ErrScope) {
		t.Errorf("Drive box not ticked: %v", err)
	}
	if _, err := os.Stat(s.store.Path); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("a refused login was saved: %v", err)
	}
}

func TestCheckErrors(t *testing.T) {
	s := newSetup(t)
	if _, err := s.run(t, "check", nil); !errors.Is(err, auth.ErrNeedLogin) {
		t.Errorf("never signed in: %v", err)
	}
	if err := s.store.Save(&auth.Token{RefreshToken: "rt"}); err != nil {
		t.Fatal(err)
	}
	s.f.limited = true
	var ae *graph.APIError
	if _, err := s.run(t, "check", nil); !errors.As(err, &ae) || ae.Status != 403 || ae.Code != "rateLimitExceeded" {
		t.Errorf("rate limit: %v", err)
	}
	s.f.revoked = true
	if _, err := s.run(t, "check", nil); !errors.Is(err, auth.ErrNeedLogin) {
		t.Errorf("refresh token expired: %v", err)
	}
}

func TestWebClientRefused(t *testing.T) {
	s := newSetup(t)
	if err := os.WriteFile(s.file, []byte(`{"web":{"client_id":"id"}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := s.run(t, "login", nil); err == nil || !strings.Contains(err.Error(), "Desktop app") {
		t.Errorf("web client: %v", err)
	}
}

// audit 6.160.8 R2-04: the probe kept a whole Drive login in a plain file, out of the keyring the daemon uses.
// Kept as the daemon keeps it now: its refresh token in the keyring (account "gdrive-probe"); `logout` drops it.
func TestProbeKeepsItsLoginInTheKeyring(t *testing.T) {
	s := store("/state")
	k, ok := s.Keyring.(*auth.SecretTool)
	if !ok || k.Account != "gdrive-probe" || s.Path != "/state/hoangducdt/gdrive-probe/token.json" {
		t.Fatalf("%+v", s)
	}
}
