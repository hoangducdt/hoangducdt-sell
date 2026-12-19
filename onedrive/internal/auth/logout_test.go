package auth

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"
)

// audit 6.159.10 F-R2-03 / F-08: signing out while a token refresh ran: the refresh saved its token after
// the sign-out deleted it — after a restart the account was signed in again
func TestLogoutDuringRefreshStaysLoggedOut(t *testing.T) {
	srv, f, st, _ := setup(t)
	started, release := make(chan struct{}), make(chan struct{})
	srv.Handle("POST /consumers/oauth2/v2.0/token", func(w http.ResponseWriter, r *http.Request) {
		close(started)
		<-release
		a, rt := srv.Issue()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": a, "refresh_token": rt, "expires_in": 3600, "token_type": "Bearer"})
	})
	src, _ := loggedIn(t, srv, f, st)
	done := make(chan error, 1)
	go func() { _, err := src.Token(context.Background()); done <- err }()
	<-started
	if err := src.Logout(); err != nil {
		t.Fatal(err)
	}
	close(release)
	if err := <-done; err == nil {
		t.Fatal("a token after signing out")
	}
	if !src.NeedLogin() {
		t.Fatal("signed in again")
	}
	if _, err := st.Load(); err == nil {
		t.Fatal("the token was saved again after signing out")
	}
	again, err := NewSource(f, st)
	if err != nil || !again.NeedLogin() {
		t.Fatalf("after a restart: signed in (%v)", err)
	}
}
