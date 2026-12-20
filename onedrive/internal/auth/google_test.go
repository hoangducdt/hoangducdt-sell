package auth

import (
	"context"
	"encoding/json"
	"errors"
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
