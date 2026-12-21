// Package auth signs in — a Microsoft account (Personal) with the device-code flow of the consumers
// authority, a Google one through the browser (google.go) — and keeps the token fresh: one refresh at a time however many callers ask, the rotated refresh
// token replacing the old one, saved atomically 0600 (docs/6.159.1-onedrive-design.md, decision 6). The
// daemon never starts a login by itself: when the refresh token is refused it reports ErrNeedLogin.
package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/remote"
)

// DefaultAuthority is the identity platform for personal Microsoft accounts only.
const DefaultAuthority = "https://login.microsoftonline.com/consumers"

// Scopes asked at login (Files.ReadWrite.All: folders shared with the user; offline_access: a refresh token).
// Nothing more: the daemon asks only for drives (/me/drive) — User.Read went unused (audit 6.159.10 F-R2-12).
var Scopes = []string{"Files.ReadWrite", "Files.ReadWrite.All", "offline_access"}

// How a sign-in ends, the same for every provider.
var (
	ErrNeedLogin = remote.ErrNeedLogin
	ErrDeclined  = remote.ErrDeclined
	ErrExpired   = remote.ErrExpired
)

// refreshMargin: a token this close to expiry is refreshed before use.
const refreshMargin = 2 * time.Minute

// Flow talks to the identity platform.
type Flow struct {
	ClientID  string
	Authority string       // [DefaultAuthority]
	HTTP      *http.Client // [a client on graph.NewTransport(false, false)]

	// Sleep waits between device-code polls [a timer honouring ctx]; tests make it instant.
	Sleep func(ctx context.Context, d time.Duration) error

	now func() time.Time
}

func (f *Flow) authority() string {
	if f.Authority == "" {
		return DefaultAuthority
	}
	return strings.TrimRight(f.Authority, "/")
}

func (f *Flow) clock() time.Time {
	if f.now != nil {
		return f.now()
	}
	return time.Now()
}

// DeviceCode is what the user needs: open VerificationURI, type UserCode.
type DeviceCode struct {
	UserCode        string `json:"user_code"`
	VerificationURI string `json:"verification_uri"`
	Message         string `json:"message"`
	ExpiresIn       int    `json:"expires_in"`
	Interval        int    `json:"interval"`
	DeviceCode      string `json:"device_code"`
}

func (f *Flow) post(ctx context.Context, path string, form url.Values, out any) error {
	return post(ctx, f.HTTP, f.authority()+path, form, out)
}

// post sends a form and decodes the JSON answer. No answer: *graph.NetError; 4xx/5xx: *graph.APIError.
func post(ctx context.Context, hc *http.Client, u string, form url.Values, out any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, u, strings.NewReader(form.Encode()))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")
	if hc == nil {
		hc = &http.Client{Transport: graph.NewTransport(false, false)}
	}
	resp, err := hc.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return &graph.NetError{Err: err}
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return &graph.NetError{Err: err}
	}
	if resp.StatusCode >= 400 {
		return graph.ParseError(resp.StatusCode, b)
	}
	if err := json.Unmarshal(b, out); err != nil {
		return fmt.Errorf("auth: %s: %w", req.URL.Path, err)
	}
	return nil
}

// StartDeviceLogin asks for a device code.
func (f *Flow) StartDeviceLogin(ctx context.Context) (*DeviceCode, error) {
	var dc DeviceCode
	err := f.post(ctx, "/oauth2/v2.0/devicecode", url.Values{
		"client_id": {f.ClientID}, "scope": {strings.Join(Scopes, " ")},
	}, &dc)
	if err != nil {
		return nil, err
	}
	if dc.DeviceCode == "" || dc.UserCode == "" {
		return nil, errors.New("auth: device code answer without a code")
	}
	return &dc, nil
}

type tokenAnswer struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
	ExpiresIn    int64  `json:"expires_in"`
	Scope        string `json:"scope"`
}

func (f *Flow) grant(ctx context.Context, form url.Values) (*Token, error) {
	form.Set("client_id", f.ClientID)
	return grant(ctx, f.HTTP, f.authority()+"/oauth2/v2.0/token", form, f.clock())
}

func grant(ctx context.Context, hc *http.Client, u string, form url.Values, now time.Time) (*Token, error) {
	var a tokenAnswer
	if err := post(ctx, hc, u, form, &a); err != nil {
		return nil, err
	}
	if a.AccessToken == "" {
		return nil, errors.New("auth: token answer without an access token")
	}
	return &Token{AccessToken: a.AccessToken, RefreshToken: a.RefreshToken, Scope: a.Scope,
		Expiry: now.Add(time.Duration(a.ExpiresIn) * time.Second)}, nil
}

// PollDeviceLogin waits until the user finishes at VerificationURI (polling at the interval Microsoft
// gave, slower when told slow_down; a network hiccup does not end the wait), until the code expires, or
// until ctx is cancelled.
func (f *Flow) PollDeviceLogin(ctx context.Context, dc *DeviceCode) (*Token, error) {
	sleep := f.Sleep
	if sleep == nil {
		sleep = func(ctx context.Context, d time.Duration) error {
			t := time.NewTimer(d)
			defer t.Stop()
			select {
			case <-t.C:
				return nil
			case <-ctx.Done():
				return ctx.Err()
			}
		}
	}
	interval := time.Duration(max(dc.Interval, 1)) * time.Second
	expiresIn := dc.ExpiresIn
	if expiresIn <= 0 {
		expiresIn = 900
	}
	deadline := f.clock().Add(time.Duration(expiresIn) * time.Second)
	for {
		if err := sleep(ctx, interval); err != nil {
			return nil, err
		}
		if !f.clock().Before(deadline) {
			return nil, ErrExpired
		}
		t, err := f.grant(ctx, url.Values{
			"grant_type": {"urn:ietf:params:oauth:grant-type:device_code"}, "device_code": {dc.DeviceCode},
		})
		if err == nil {
			if t.RefreshToken == "" {
				return nil, errors.New("auth: no refresh token (offline_access not granted)")
			}
			return t, nil
		}
		var ae *graph.APIError
		switch {
		case graph.IsOffline(err):
			continue
		case errors.As(err, &ae) && ae.Code == "authorization_pending":
			continue
		case errors.As(err, &ae) && ae.Code == "slow_down":
			interval += 5 * time.Second
			continue
		case errors.As(err, &ae) && ae.Code == "authorization_declined":
			return nil, ErrDeclined
		case errors.As(err, &ae) && (ae.Code == "expired_token" || ae.Code == "code_expired"):
			return nil, ErrExpired
		}
		return nil, err
	}
}

// Refresh trades a refresh token for a new access token (and, usually, a new refresh token).
func (f *Flow) Refresh(ctx context.Context, refreshToken string) (*Token, error) {
	return f.grant(ctx, url.Values{
		"grant_type": {"refresh_token"}, "refresh_token": {refreshToken}, "scope": {strings.Join(Scopes, " ")},
	})
}

// Login runs the device-code flow: show gets the page and the code.
func (f *Flow) Login(ctx context.Context, show func(remote.Prompt)) (*Token, error) {
	dc, err := f.StartDeviceLogin(ctx)
	if err != nil {
		return nil, err
	}
	show(remote.Prompt{URL: dc.VerificationURI, Code: dc.UserCode, ExpiresIn: dc.ExpiresIn})
	return f.PollDeviceLogin(ctx, dc)
}

// refused: the provider will not take this refresh token any more; only a new login helps.
func refused(err error) bool {
	var ae *graph.APIError
	return errors.As(err, &ae) && ae.Status >= 400 && ae.Status < 500 &&
		(ae.Code == "invalid_grant" || ae.Code == "interaction_required" || ae.Code == "unauthorized_client")
}

// appRevoked: the application signing in is no longer accepted (its secret revoked, the client deleted or
// turned off by the provider) — audit 6.160.8 R2-02
func appRevoked(err error) bool {
	var ae *graph.APIError
	return errors.As(err, &ae) && ae.Status >= 400 && ae.Status < 500 &&
		(ae.Code == "invalid_client" || ae.Code == "deleted_client" || ae.Code == "disabled_client")
}

// Provider is how one provider signs in (Flow: Microsoft, Google).
type Provider interface {
	Login(ctx context.Context, show func(remote.Prompt)) (*Token, error)
	Refresh(ctx context.Context, refreshToken string) (*Token, error)
	clock() time.Time
}

// Source is the graph.TokenSource of the daemon.
type Source struct {
	flow  Provider
	store Store

	mu        sync.Mutex
	tok       *Token
	needLogin bool
	inflight  *call
	// gen counts sign-ins and sign-outs: a refresh begun before one is void — it neither saves nor uses its
	// token (a sign-out during a refresh came back after a restart — audit 6.159.10 F-R2-03)
	gen int
}

type call struct {
	done chan struct{}
	tok  string
	err  error
}

var _ graph.TokenSource = (*Source)(nil)

// NewSource loads the saved login. No login yet is not an error: NeedLogin reports it.
func NewSource(f Provider, s Store) (*Source, error) {
	src := &Source{flow: f, store: s}
	t, err := s.Load()
	switch {
	case errors.Is(err, ErrNeedLogin):
		src.needLogin = true
	case errors.Is(err, ErrLocked): // (looked at again each time a token is asked for)
	case err != nil:
		return nil, err
	default:
		src.tok = t
	}
	return src, nil
}

// NeedLogin reports whether a login is needed before anything can be fetched.
func (s *Source) NeedLogin() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.needLogin
}

// Token returns a valid access token, refreshing first when it is close to expiry. Concurrent callers
// share one refresh; a caller giving up (ctx) does not cancel it for the others.
func (s *Source) Token(ctx context.Context) (string, error) {
	s.mu.Lock()
	if s.tok == nil && !s.needLogin {
		s.mu.Unlock()
		if err := s.load(); err != nil {
			return "", err
		}
		s.mu.Lock()
	}
	if s.needLogin || s.tok == nil {
		s.mu.Unlock()
		return "", ErrNeedLogin
	}
	if s.flow.clock().Add(refreshMargin).Before(s.tok.Expiry) {
		t := s.tok.AccessToken
		s.mu.Unlock()
		return t, nil
	}
	c := s.inflight
	if c == nil {
		c = &call{done: make(chan struct{})}
		s.inflight = c
		go s.refresh(c, s.tok.RefreshToken, s.gen)
	}
	s.mu.Unlock()
	select {
	case <-c.done:
		return c.tok, c.err
	case <-ctx.Done():
		return "", ctx.Err()
	}
}

// load reads the login the keyring did not give at the start. Still locked: like being offline — tried
// again later.
func (s *Source) load() error {
	s.mu.Lock()
	gen := s.gen
	s.mu.Unlock()
	t, err := s.store.Load() // (unlocked: it may wait for the user)
	s.mu.Lock()
	defer s.mu.Unlock()
	switch {
	case gen != s.gen || s.tok != nil:
	case errors.Is(err, ErrNeedLogin):
		s.needLogin = true
	case errors.Is(err, ErrLocked):
		return &remote.NetError{Err: err}
	case err != nil:
		return err
	default:
		s.tok = t
	}
	return nil
}

func (s *Source) refresh(c *call, rt string, gen int) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	t, err := s.flow.Refresh(ctx, rt)

	s.mu.Lock()
	defer s.mu.Unlock()
	switch {
	case gen != s.gen: // signed out (or in again) meanwhile
		c.err = ErrNeedLogin
		if s.tok != nil && !s.needLogin {
			c.tok, c.err = s.tok.AccessToken, nil
		}
	case err == nil:
		if t.RefreshToken == "" { // not rotated this time: the old one stays valid
			t.RefreshToken = rt
		}
		// the provider may have spent the old refresh token already: keep the new one in memory even if
		// saving fails, and say so (the next refresh saves again).
		s.tok = t
		c.tok = t.AccessToken
		if serr := s.store.Save(t); serr != nil {
			c.err = fmt.Errorf("auth: token refreshed but not saved: %w", serr)
		}
	case appRevoked(err): // (the login kept: signing in again with the same application would fail the same)
		c.err = fmt.Errorf("%w: %v", remote.ErrAppRevoked, err)
	case refused(err):
		s.needLogin = true
		c.err = fmt.Errorf("%w: %v", ErrNeedLogin, err)
	default: // offline / server error: the login stays, the caller retries later
		c.err = err
	}
	s.inflight = nil
	close(c.done)
}

// Invalidate marks tok as refused by the server, so the next Token refreshes. A token already replaced
// (another caller refreshed meanwhile) is left alone.
func (s *Source) Invalidate(tok string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.tok != nil && s.tok.AccessToken == tok {
		s.tok.Expiry = time.Time{}
	}
}

// Login signs in: show gets what the user needs, then the token is saved and used.
func (s *Source) Login(ctx context.Context, show func(remote.Prompt)) error {
	t, err := s.flow.Login(ctx, show)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.store.Save(t); err != nil {
		return err
	}
	s.tok, s.needLogin = t, false
	s.gen++
	return nil
}

// Logout forgets the login.
func (s *Source) Logout() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.tok, s.needLogin = nil, true
	s.gen++
	return s.store.Delete()
}
