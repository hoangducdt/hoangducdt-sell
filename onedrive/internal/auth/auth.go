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

const DefaultAuthority = "https://login.microsoftonline.com/consumers"

var Scopes = []string{"Files.ReadWrite", "Files.ReadWrite.All", "offline_access"}

var (
	ErrNeedLogin = remote.ErrNeedLogin
	ErrDeclined  = remote.ErrDeclined
	ErrExpired   = remote.ErrExpired
)

const refreshMargin = 2 * time.Minute

type Flow struct {
	ClientID  string
	Authority string
	HTTP      *http.Client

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

func (f *Flow) Refresh(ctx context.Context, refreshToken string) (*Token, error) {
	return f.grant(ctx, url.Values{
		"grant_type": {"refresh_token"}, "refresh_token": {refreshToken}, "scope": {strings.Join(Scopes, " ")},
	})
}

func (f *Flow) Login(ctx context.Context, show func(remote.Prompt)) (*Token, error) {
	dc, err := f.StartDeviceLogin(ctx)
	if err != nil {
		return nil, err
	}
	show(remote.Prompt{URL: dc.VerificationURI, Code: dc.UserCode, ExpiresIn: dc.ExpiresIn})
	return f.PollDeviceLogin(ctx, dc)
}

func refused(err error) bool {
	var ae *graph.APIError
	return errors.As(err, &ae) && ae.Status >= 400 && ae.Status < 500 &&
		(ae.Code == "invalid_grant" || ae.Code == "interaction_required" || ae.Code == "unauthorized_client")
}

func appRevoked(err error) bool {
	var ae *graph.APIError
	return errors.As(err, &ae) && ae.Status >= 400 && ae.Status < 500 &&
		(ae.Code == "invalid_client" || ae.Code == "deleted_client" || ae.Code == "disabled_client")
}

type Provider interface {
	Login(ctx context.Context, show func(remote.Prompt)) (*Token, error)
	Refresh(ctx context.Context, refreshToken string) (*Token, error)
	clock() time.Time
}

type Source struct {
	flow  Provider
	store Store

	mu        sync.Mutex
	tok       *Token
	needLogin bool
	inflight  *call
	gen       int
}

type call struct {
	done chan struct{}
	tok  string
	err  error
}

var _ graph.TokenSource = (*Source)(nil)

func NewSource(f Provider, s Store) (*Source, error) {
	src := &Source{flow: f, store: s}
	t, err := s.Load()
	switch {
	case errors.Is(err, ErrNeedLogin):
		src.needLogin = true
	case errors.Is(err, ErrLocked):
	case err != nil:
		return nil, err
	default:
		src.tok = t
	}
	return src, nil
}

func (s *Source) NeedLogin() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.needLogin
}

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

func (s *Source) load() error {
	s.mu.Lock()
	gen := s.gen
	s.mu.Unlock()
	t, err := s.store.Load()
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
	case gen != s.gen:
		c.err = ErrNeedLogin
		if s.tok != nil && !s.needLogin {
			c.tok, c.err = s.tok.AccessToken, nil
		}
	case err == nil:
		if t.RefreshToken == "" {
			t.RefreshToken = rt
		}
		s.tok = t
		c.tok = t.AccessToken
		if serr := s.store.Save(t); serr != nil {
			c.err = fmt.Errorf("auth: token refreshed but not saved: %w", serr)
		}
	case appRevoked(err):
		c.err = fmt.Errorf("%w: %v", remote.ErrAppRevoked, err)
	case refused(err):
		s.needLogin = true
		c.err = fmt.Errorf("%w: %v", ErrNeedLogin, err)
	default:
		c.err = err
	}
	s.inflight = nil
	close(c.done)
}

func (s *Source) Invalidate(tok string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.tok != nil && s.tok.AccessToken == tok {
		s.tok.Expiry = time.Time{}
	}
}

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

func (s *Source) Logout() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.tok, s.needLogin = nil, true
	s.gen++
	return s.store.Delete()
}
