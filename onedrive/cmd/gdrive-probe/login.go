package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strings"
	"time"

	"sell-onedrive/internal/auth"
	"sell-onedrive/internal/graph"
)

// scope: read and write the whole Drive, what the sync will need. The device-code flow refuses it, hence the
// loopback one. The probe itself only reads.
const scope = "https://www.googleapis.com/auth/drive"

var errScope = errors.New("signed in, but access to Google Drive was not granted: tick the Drive box on the consent screen")

// client is the "Desktop app" OAuth client; google marks its secret as not confidential, but it is the
// user's, so it is never printed.
type client struct {
	ID     string `json:"client_id"`
	Secret string `json:"client_secret"`
}

// loadClient reads the JSON file the Google Cloud Console offers for a Desktop client.
func loadClient(path string) (client, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return client{}, err
	}
	var f struct {
		Installed client `json:"installed"`
	}
	if err := json.Unmarshal(b, &f); err != nil {
		return client{}, fmt.Errorf("%s: %w", path, err)
	}
	if f.Installed.ID == "" {
		return client{}, fmt.Errorf("%s: no \"installed\" client: create an OAuth client of type Desktop app", path)
	}
	return f.Installed, nil
}

// google is the set of endpoints (tests point it at a fake server).
type google struct {
	authURL, tokenURL, driveURL string
	http                        *http.Client
}

// apiError is a 4xx/5xx answer: Reason is "invalid_grant" (token endpoint) or "rateLimitExceeded" (Drive).
type apiError struct {
	Status  int
	Reason  string
	Message string
}

func (e *apiError) Error() string {
	return fmt.Sprintf("google: HTTP %d %s: %s", e.Status, e.Reason, e.Message)
}

// parseError reads both shapes: {"error":"invalid_grant","error_description":…} of the token endpoint and
// {"error":{"code":403,"message":…,"errors":[{"reason":…}]}} of Drive.
func parseError(status int, b []byte) error {
	e := &apiError{Status: status}
	var flat struct {
		Error       string `json:"error"`
		Description string `json:"error_description"`
	}
	var nested struct {
		Error struct {
			Message string `json:"message"`
			Errors  []struct {
				Reason string `json:"reason"`
			} `json:"errors"`
		} `json:"error"`
	}
	if json.Unmarshal(b, &flat) == nil {
		e.Reason, e.Message = flat.Error, flat.Description
	} else if json.Unmarshal(b, &nested) == nil {
		e.Message = nested.Error.Message
		if len(nested.Error.Errors) > 0 {
			e.Reason = nested.Error.Errors[0].Reason
		}
	}
	return e
}

func (g *google) do(req *http.Request, out any) error {
	resp, err := g.http.Do(req)
	if err != nil {
		return &graph.NetError{Err: err}
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return &graph.NetError{Err: err}
	}
	if resp.StatusCode >= 400 {
		return parseError(resp.StatusCode, b)
	}
	return json.Unmarshal(b, out)
}

// grant calls the token endpoint.
func (g *google) grant(ctx context.Context, c client, form url.Values) (*auth.Token, error) {
	form.Set("client_id", c.ID)
	if c.Secret != "" {
		form.Set("client_secret", c.Secret)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, g.tokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	var a struct {
		AccessToken  string `json:"access_token"`
		RefreshToken string `json:"refresh_token"`
		ExpiresIn    int64  `json:"expires_in"`
		Scope        string `json:"scope"`
	}
	if err := g.do(req, &a); err != nil {
		return nil, err
	}
	if a.AccessToken == "" {
		return nil, errors.New("google: token answer without an access token")
	}
	return &auth.Token{AccessToken: a.AccessToken, RefreshToken: a.RefreshToken, Scope: a.Scope,
		Expiry: time.Now().Add(time.Duration(a.ExpiresIn) * time.Second)}, nil
}

// login runs the authorization-code flow with PKCE: open gets the page to show in the browser, which then
// comes back to a one-off server on 127.0.0.1.
func (g *google) login(ctx context.Context, c client, open func(string)) (*auth.Token, error) {
	ln, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	redirect := "http://" + ln.Addr().String()
	state, verifier := rand.Text(), rand.Text()+rand.Text() // 52 characters, the standard asks for 43–128
	sum := sha256.Sum256([]byte(verifier))

	type answer struct {
		code string
		err  error
	}
	got := make(chan answer, 1)
	srv := &http.Server{ReadHeaderTimeout: 10 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		// any page or program on this machine can call this port: only the answer to our own request counts
		if r.URL.Path != "/" || q.Get("state") != state {
			http.Error(w, "not the sign-in answer", http.StatusBadRequest)
			return
		}
		a := answer{code: q.Get("code")}
		switch e := q.Get("error"); {
		case e == "access_denied":
			a.err = auth.ErrDeclined
		case e != "":
			a.err = fmt.Errorf("google: sign-in refused: %q", e)
		case a.code == "":
			a.err = errors.New("google: sign-in answer without a code")
		}
		fmt.Fprintln(w, "Done: you can close this tab and go back to the terminal.")
		select {
		case got <- a:
		default: // the page reloaded
		}
	})}
	go func() { _ = srv.Serve(ln) }()
	defer func() {
		// let the browser get its page before the port closes
		sctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		if srv.Shutdown(sctx) != nil {
			srv.Close()
		}
	}()

	open(g.authURL + "?" + url.Values{
		"client_id": {c.ID}, "redirect_uri": {redirect}, "response_type": {"code"}, "scope": {scope}, "state": {state},
		"code_challenge":        {base64.RawURLEncoding.EncodeToString(sum[:])},
		"code_challenge_method": {"S256"},
		// a second sign-in gets a refresh token too
		"access_type": {"offline"}, "prompt": {"consent"},
	}.Encode())

	var a answer
	select {
	case a = <-got:
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	if a.err != nil {
		return nil, a.err
	}
	t, err := g.grant(ctx, c, url.Values{"grant_type": {"authorization_code"}, "code": {a.code},
		"code_verifier": {verifier}, "redirect_uri": {redirect}})
	if err != nil {
		return nil, err
	}
	if !slices.Contains(strings.Fields(t.Scope), scope) {
		return nil, errScope
	}
	if t.RefreshToken == "" {
		return nil, errors.New("google: token answer without a refresh token")
	}
	return t, nil
}
