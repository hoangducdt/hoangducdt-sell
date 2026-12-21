package graph

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/rand/v2"
	"net"
	"net/http"
	"sell-onedrive/internal/limit"
	"strconv"
	"strings"
	"sync"
	"time"
)

const DefaultBaseURL = "https://graph.microsoft.com/v1.0"

type TokenSource interface {
	Token(ctx context.Context) (string, error)
	Invalidate(token string)
}

type Options struct {
	BaseURL       string
	Token         TokenSource
	MaxConcurrent int
	MaxRetries    int
	NetRetries    int
	BaseDelay     time.Duration
	MaxDelay      time.Duration
	MaxRetryAfter time.Duration
	HTTP11        bool
	IPv4Only      bool
	UserAgent     string
	HTTPClient    *http.Client

	ParseError func(status int, body []byte) *APIError
	Limited    func(*APIError) bool

	sleep func(ctx context.Context, d time.Duration) error
	now   func() time.Time
	rand  func() float64
}

type Client struct {
	Upload, Download *limit.Limiter

	o     Options
	http  *http.Client
	slots chan struct{}

	mu        sync.Mutex
	notBefore time.Time
}

func New(o Options) *Client {
	if o.BaseURL == "" {
		o.BaseURL = DefaultBaseURL
	}
	o.BaseURL = strings.TrimRight(o.BaseURL, "/")
	if o.MaxConcurrent <= 0 {
		o.MaxConcurrent = 8
	}
	if o.MaxRetries <= 0 {
		o.MaxRetries = 6
	}
	if o.NetRetries < 0 {
		o.NetRetries = 0
	} else if o.NetRetries == 0 {
		o.NetRetries = 2
	}
	if o.BaseDelay <= 0 {
		o.BaseDelay = time.Second
	}
	if o.MaxDelay <= 0 {
		o.MaxDelay = time.Minute
	}
	if o.MaxRetryAfter <= 0 {
		o.MaxRetryAfter = time.Hour
	}
	if o.UserAgent == "" {
		o.UserAgent = "sell-onedrive"
	}
	if o.ParseError == nil {
		o.ParseError = ParseError
	}
	if o.sleep == nil {
		o.sleep = sleepCtx
	}
	if o.now == nil {
		o.now = time.Now
	}
	if o.rand == nil {
		o.rand = rand.Float64
	}
	hc := o.HTTPClient
	if hc == nil {
		hc = &http.Client{Transport: NewTransport(o.HTTP11, o.IPv4Only)}
	}
	return &Client{o: o, http: hc, slots: make(chan struct{}, o.MaxConcurrent), Upload: limit.New(0), Download: limit.New(0)}
}

func NewTransport(http11, ipv4Only bool) *http.Transport {
	d := &net.Dialer{Timeout: 30 * time.Second, KeepAlive: 30 * time.Second}
	network := dialNetwork(ipv4Only)
	t := &http.Transport{
		Proxy: http.ProxyFromEnvironment,
		DialContext: func(ctx context.Context, _, addr string) (net.Conn, error) {
			return d.DialContext(ctx, network, addr)
		},
		MaxIdleConns:          32,
		MaxIdleConnsPerHost:   16,
		IdleConnTimeout:       90 * time.Second,
		TLSHandshakeTimeout:   15 * time.Second,
		ExpectContinueTimeout: time.Second,
		ResponseHeaderTimeout: 2 * time.Minute,
	}
	var p http.Protocols
	p.SetHTTP1(true)
	if !http11 {
		p.SetHTTP2(true)
		t.ForceAttemptHTTP2 = true
		t.HTTP2 = &http.HTTP2Config{SendPingTimeout: 30 * time.Second, PingTimeout: 15 * time.Second}
	}
	t.Protocols = &p
	return t
}

func dialNetwork(ipv4Only bool) string {
	if ipv4Only {
		return "tcp4"
	}
	return "tcp"
}

type Request struct {
	Method string
	URL    string
	Header http.Header
	Body   func() (io.Reader, error)
	NoAuth bool
	Again  func(context.Context) error
}

func (c *Client) Do(ctx context.Context, r *Request) (*http.Response, error) {
	url := r.URL
	if !strings.HasPrefix(url, "https://") && !strings.HasPrefix(url, "http://") {
		url = c.o.BaseURL + "/" + strings.TrimLeft(url, "/")
	}
	method := r.Method
	if method == "" {
		method = http.MethodGet
	}
	retries, netRetries, reauthed := 0, 0, false
	for try := 0; ; try++ {
		if err := c.waitThrottle(ctx); err != nil {
			return nil, err
		}
		if try > 0 && r.Again != nil {
			if err := r.Again(ctx); err != nil {
				return nil, err
			}
		}
		resp, tok, err := c.send(ctx, method, url, r)
		if err != nil {
			if ctx.Err() != nil {
				return nil, ctx.Err()
			}
			var ne *NetError
			if !errors.As(err, &ne) {
				return nil, err
			}
			if netRetries >= c.o.NetRetries {
				return nil, err
			}
			if err := c.o.sleep(ctx, c.backoff(netRetries)); err != nil {
				return nil, err
			}
			netRetries++
			continue
		}
		if resp.StatusCode < 400 {
			return resp, nil
		}
		apiErr := c.o.ParseError(resp.StatusCode, readSome(resp))

		if resp.StatusCode == http.StatusUnauthorized && c.o.Token != nil && !r.NoAuth && !reauthed {
			c.o.Token.Invalidate(tok)
			reauthed = true
			continue
		}
		wait, retryable := c.retryDelay(resp, retries)
		if !retryable && c.o.Limited != nil && c.o.Limited(apiErr) {
			wait, retryable = c.backoff(retries), true
			c.throttle(wait)
		}
		apiErr.RetryAfter = retryAfterOf(resp, c.o.now())
		if !retryable || retries >= c.o.MaxRetries {
			return nil, apiErr
		}
		if err := c.o.sleep(ctx, wait); err != nil {
			return nil, err
		}
		retries++
	}
}

func (c *Client) send(ctx context.Context, method, url string, r *Request) (*http.Response, string, error) {
	var body io.Reader
	if r.Body != nil {
		b, err := r.Body()
		if err != nil {
			return nil, "", fmt.Errorf("graph: request body: %w", err)
		}
		body = b
	}
	req, err := http.NewRequestWithContext(ctx, method, url, body)
	if err != nil {
		return nil, "", err
	}
	if l, ok := body.(interface{ Len() int }); ok && req.ContentLength == 0 {
		if n := l.Len(); n > 0 {
			req.ContentLength = int64(n)
		} else {
			req.Body, req.GetBody = http.NoBody, func() (io.ReadCloser, error) { return http.NoBody, nil }
		}
	}
	for k, v := range r.Header {
		req.Header[k] = v
	}
	req.Header.Set("User-Agent", c.o.UserAgent)
	var tok string
	if c.o.Token != nil && !r.NoAuth {
		if tok, err = c.o.Token.Token(ctx); err != nil {
			return nil, "", err
		}
		req.Header.Set("Authorization", "Bearer "+tok)
	}
	select {
	case c.slots <- struct{}{}:
	case <-ctx.Done():
		return nil, tok, ctx.Err()
	}
	resp, err := c.http.Do(req)
	if err != nil {
		c.release()
		return nil, tok, &NetError{Err: err}
	}
	resp.Body = &slotBody{ReadCloser: resp.Body, release: c.release}
	return resp, tok, nil
}

func (c *Client) release() { <-c.slots }

type slotBody struct {
	io.ReadCloser
	once    sync.Once
	release func()
}

func (b *slotBody) Close() error {
	err := b.ReadCloser.Close()
	b.once.Do(b.release)
	return err
}

func readSome(resp *http.Response) []byte {
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	resp.Body.Close()
	return b
}

func (c *Client) retryDelay(resp *http.Response, attempt int) (time.Duration, bool) {
	switch resp.StatusCode {
	case http.StatusTooManyRequests, http.StatusServiceUnavailable:
		if d, ok := parseRetryAfter(resp.Header.Get("Retry-After"), c.o.now()); ok {
			d = min(d, c.o.MaxRetryAfter)
			c.throttle(d)
			return d, true
		}
		return c.backoff(attempt), true
	case http.StatusInternalServerError, http.StatusBadGateway, http.StatusGatewayTimeout,
		509:
		return c.backoff(attempt), true
	}
	return 0, false
}

func (c *Client) backoff(attempt int) time.Duration {
	d := c.o.MaxDelay
	if attempt < 30 {
		d = min(c.o.BaseDelay<<attempt, c.o.MaxDelay)
	}
	return d/2 + time.Duration(c.o.rand()*float64(d/2))
}

func (c *Client) throttle(d time.Duration) {
	c.mu.Lock()
	if t := c.o.now().Add(d); t.After(c.notBefore) {
		c.notBefore = t
	}
	c.mu.Unlock()
}

func (c *Client) waitThrottle(ctx context.Context) error {
	c.mu.Lock()
	d := c.notBefore.Sub(c.o.now())
	c.mu.Unlock()
	if d <= 0 {
		return ctx.Err()
	}
	return c.o.sleep(ctx, d)
}

func parseRetryAfter(v string, now time.Time) (time.Duration, bool) {
	v = strings.TrimSpace(v)
	if v == "" {
		return 0, false
	}
	if n, err := strconv.ParseInt(v, 10, 64); err == nil {
		if n < 0 || n > int64(365*24*time.Hour/time.Second) {
			return 0, false
		}
		return time.Duration(n) * time.Second, true
	}
	if t, err := http.ParseTime(v); err == nil {
		return max(t.Sub(now), 0), true
	}
	return 0, false
}

func retryAfterOf(resp *http.Response, now time.Time) time.Duration {
	d, _ := parseRetryAfter(resp.Header.Get("Retry-After"), now)
	return d
}

func sleepCtx(ctx context.Context, d time.Duration) error {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-t.C:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (c *Client) GetJSON(ctx context.Context, path string, out any) error {
	resp, err := c.Do(ctx, &Request{Method: http.MethodGet, URL: path, Header: http.Header{"Accept": {"application/json"}}})
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if err := json.NewDecoder(resp.Body).Decode(out); err != nil {
		return fmt.Errorf("graph: decode %s: %w", path, err)
	}
	return nil
}
