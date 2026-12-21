package auth

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"sell-onedrive/internal/gdrivetest"
	"sell-onedrive/internal/remote"
)

// memKeyring is a Secret Service in memory.
type memKeyring struct {
	secret string
	err    error
	sets   int
}

func (k *memKeyring) Get() (string, error) { return k.secret, k.err }
func (k *memKeyring) Set(s string) error {
	if k.err == nil {
		k.secret, k.sets = s, k.sets+1
	}
	return k.err
}
func (k *memKeyring) Delete() error { k.secret = ""; return k.err }

// answer is the browser coming back from the consent page.
func answer(t *testing.T, page string, q url.Values) {
	u, err := url.Parse(page)
	if err != nil {
		t.Error(err)
		return
	}
	q.Set("state", u.Query().Get("state"))
	resp, err := http.Get(u.Query().Get("redirect_uri") + "/?" + q.Encode())
	if err != nil {
		t.Error(err)
		return
	}
	resp.Body.Close()
}

func googleSource(t *testing.T, k Keyring) (*gdrivetest.Server, *Google, Store, *Source) {
	srv := gdrivetest.New(t)
	g := &Google{Client: GoogleClient{ID: "id", Secret: "s3cret"}, AuthURL: "https://accounts.invalid/auth", TokenURL: srv.URL + "/token", HTTP: srv.Client()}
	st := Store{Path: filepath.Join(t.TempDir(), "gdrive/token.json"), Keyring: k}
	src, err := NewSource(g, st)
	if err != nil || !src.NeedLogin() {
		t.Fatalf("fresh: %v", err)
	}
	return srv, g, st, src
}

func signIn(t *testing.T, src *Source) {
	t.Helper()
	if err := src.Login(context.Background(), func(p remote.Prompt) {
		if p.Code != "" || p.ExpiresIn <= 0 {
			t.Errorf("no code to type in a browser's sign-in: %+v", p)
		}
		go answer(t, p.URL, url.Values{"code": {"c0de"}})
	}); err != nil {
		t.Fatal(err)
	}
}

func TestGoogleLoginKeepsTheTokenInTheKeyring(t *testing.T) {
	k := &memKeyring{}
	srv, g, st, src := googleSource(t, k)
	signIn(t, src)
	b, err := os.ReadFile(st.Path)
	if err != nil || k.secret != "rt" || strings.Contains(string(b), `"rt"`) || strings.Contains(string(b), "at1") {
		t.Fatalf("keyring %q, file %s, %v", k.secret, b, err)
	}
	// the next start: from the keyring, refreshed, nothing written to it again
	again, err := NewSource(g, st)
	if err != nil || again.NeedLogin() {
		t.Fatal(err)
	}
	if tok, err := again.Token(context.Background()); err != nil || !strings.HasPrefix(tok, "at") {
		t.Fatal(tok, err)
	}
	if k.sets != 1 {
		t.Fatalf("%d writes to the keyring", k.sets)
	}
	// locked at the start (a session logged in without a password): not signed out, tried again
	k.err = ErrLocked
	locked, err := NewSource(g, st)
	if err != nil || locked.NeedLogin() {
		t.Fatal("a locked keyring is not a sign-out", err)
	}
	if _, err := locked.Token(context.Background()); !remote.IsOffline(err) || locked.NeedLogin() {
		t.Fatalf("locked: %v", err)
	}
	k.err = nil
	if _, err := locked.Token(context.Background()); err != nil {
		t.Fatalf("unlocked: %v", err)
	}
	srv.Revoke()
	locked.Invalidate(locked.tok.AccessToken)
	if _, err := locked.Token(context.Background()); !errors.Is(err, ErrNeedLogin) || !locked.NeedLogin() {
		t.Fatalf("revoked: %v", err)
	}
	if err := src.Logout(); err != nil || k.secret != "" {
		t.Fatal("signed out, the token stays in the keyring", err)
	}
	if s, err := NewSource(g, st); err != nil || !s.NeedLogin() {
		t.Fatal(err)
	}
}

// No keyring that works: the 0600 file, as OneDrive. A login in a file moves to the keyring when it can.
func TestGoogleLoginWithoutKeyring(t *testing.T) {
	k := &memKeyring{err: errors.New("no service")}
	_, g, st, src := googleSource(t, k)
	signIn(t, src)
	var tok Token
	b, _ := os.ReadFile(st.Path)
	if err := json.Unmarshal(b, &tok); err != nil || tok.RefreshToken != "rt" || tok.InKeyring {
		t.Fatalf("%+v %v", tok, err)
	}
	if fi, _ := os.Stat(st.Path); fi.Mode().Perm() != 0o600 {
		t.Fatal(fi.Mode())
	}
	k.err = nil
	again, err := NewSource(g, st)
	if err != nil {
		t.Fatal(err)
	}
	again.tok.Expiry = time.Time{}
	if _, err := again.Token(context.Background()); err != nil {
		t.Fatal(err)
	}
	if b, _ = os.ReadFile(st.Path); k.secret != "rt" || strings.Contains(string(b), `"rt"`) {
		t.Fatalf("%s", b)
	}
}

func TestGoogleLoginRefused(t *testing.T) {
	_, _, st, src := googleSource(t, &memKeyring{})
	err := src.Login(context.Background(), func(p remote.Prompt) { go answer(t, p.URL, url.Values{"error": {"access_denied"}}) })
	if !errors.Is(err, ErrDeclined) {
		t.Fatal(err)
	}
	if _, err := os.Stat(st.Path); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("a refused login was saved")
	}
}

// audit 6.160.8 R1-17 / R4-F2: the browser said "Signed in" as soon as the code came, before it was traded and
// its scope checked — the Drive box left unticked, the browser said done and Settings "failed". It says what
// came of it now: done only once the token is had, and why not.
func TestGooglePageSaysTheOutcome(t *testing.T) {
	page := func(srv *gdrivetest.Server, k Keyring) (string, error) {
		_, g, st, _ := googleSource(t, k)
		g.TokenURL, g.HTTP = srv.URL+"/token", srv.Client()
		src, _ := NewSource(g, st)
		body := make(chan string, 1)
		err := src.Login(context.Background(), func(p remote.Prompt) {
			go func() {
				u, _ := url.Parse(p.URL)
				q := url.Values{"code": {"c0de"}, "state": {u.Query().Get("state")}}
				req, _ := http.NewRequest("GET", u.Query().Get("redirect_uri")+"/?"+q.Encode(), nil)
				req.Header.Set("Accept-Language", "en")
				resp, err := http.DefaultClient.Do(req)
				if err != nil {
					body <- err.Error()
					return
				}
				defer resp.Body.Close()
				b, _ := io.ReadAll(resp.Body)
				body <- string(b)
			}()
		})
		return <-body, err
	}
	srv := gdrivetest.New(t)
	srv.ClientID, srv.ClientSecret = "id", "s3cret"
	if b, err := page(srv, &memKeyring{}); err != nil || !strings.Contains(b, "Signed in") {
		t.Fatalf("%v: %s", err, b)
	}
	srv.Scope = "openid"
	if b, err := page(srv, &memKeyring{}); !errors.Is(err, ErrScope) || strings.Contains(b, "Signed in") || !strings.Contains(b, "Google Drive") {
		t.Fatalf("Drive box unticked: %v: %s", err, b)
	}
	srv.Scope, srv.ClientSecret = "", "other"
	if b, err := page(srv, &memKeyring{}); err == nil || strings.Contains(b, "Signed in") {
		t.Fatalf("token refused: %v: %s", err, b)
	}
}

// audit 6.160.8 R1-17: signing out said done while the refresh token stayed in the keyring (its removal
// failed, the error dropped). The file goes (signed out here); the keyring's failure is said.
func TestLogoutSaysTheKeyringKeptIt(t *testing.T) {
	k := &memKeyring{}
	_, _, st, src := googleSource(t, k)
	signIn(t, src)
	k.err = errors.New("secret-tool: no answer")
	if err := src.Logout(); err == nil {
		t.Fatal("signed out with the token left in the keyring, said done")
	}
	if _, err := os.Stat(st.Path); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("not signed out here")
	}
	k.err = nil
	signIn(t, src)
	if err := src.Logout(); err != nil || k.secret != "" {
		t.Fatalf("%v %q", err, k.secret)
	}
}

// audit 6.160.8 R3-M2: signed in with the login in the keyring, then secret-tool gone (libsecret removed): the
// lookup's error was a plain one — the start failed before mounting, as for a broken login. It is the keyring
// not usable now (ErrLocked): offline-like, tried again, the login kept.
func TestExistingKeyringLoginWithoutSecretTool(t *testing.T) {
	t.Setenv("PATH", t.TempDir())
	dir := t.TempDir()
	st := Store{Path: filepath.Join(dir, "token.json"), Keyring: &SecretTool{Account: "x", Label: "x"}}
	if err := os.WriteFile(st.Path, []byte(`{"in_keyring":true,"expiry":"2000-01-01T00:00:00Z"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := st.Load(); !errors.Is(err, ErrLocked) {
		t.Fatalf("%v", err)
	}
	if _, err := os.Stat(st.Path); err != nil {
		t.Fatal("the login was dropped")
	}
}

// audit 6.160.8 R2-02: the project's application withdrawn by Google (its secret revoked): a refresh answered
// invalid_client was a technical error for ever. Said as such — one's own application is the way out, a
// sign-in again would not help (the login kept).
func TestGoogleRefreshInvalidClientIsNotOffline(t *testing.T) {
	_, g, _, src := googleSource(t, &memKeyring{})
	signIn(t, src)
	g.Client.Secret = "withdrawn"
	src.tok.Expiry = time.Time{}
	if _, err := src.Token(context.Background()); !errors.Is(err, remote.ErrAppRevoked) || remote.IsOffline(err) {
		t.Fatalf("%v", err)
	}
	if src.NeedLogin() {
		t.Fatal("asked to sign in again: it would not help")
	}
}

// audit 6.160.8 R2-05: the keyring failing for a moment, the whole login went into token.json (0600, back in the
// keyring at the next save — by design) with nothing said. Said now, once per save, through Warn.
func TestSaveFallsBackToFileIsReported(t *testing.T) {
	var said []string
	st := Store{Path: filepath.Join(t.TempDir(), "token.json"), Keyring: &memKeyring{err: errors.New("dbus timeout")},
		Warn: func(s string) { said = append(said, s) }}
	if err := st.Save(&Token{AccessToken: "a", RefreshToken: "rt"}); err != nil {
		t.Fatal(err)
	}
	if len(said) != 1 || !strings.Contains(said[0], "keyring") {
		t.Fatalf("%q", said)
	}
	said = nil
	st.Keyring = &memKeyring{}
	if err := st.Save(&Token{AccessToken: "a", RefreshToken: "rt"}); err != nil || len(said) != 0 {
		t.Fatalf("%q %v", said, err)
	}
}
