package fetch

import (
	"context"
	"crypto/tls"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

type lanes struct {
	one, many http.RoundTripper
	only      sync.Map
}

type apartKey struct{}

func apart(ctx context.Context) context.Context { return context.WithValue(ctx, apartKey{}, true) }

func newLanes(proxy string) *lanes {
	many := transport(proxy)
	many.ForceAttemptHTTP2 = false
	many.TLSNextProto = map[string]func(string, *tls.Conn) http.RoundTripper{}
	many.TLSClientConfig = &tls.Config{NextProtos: []string{"http/1.1"}}
	many.Protocols = new(http.Protocols)
	many.Protocols.SetHTTP1(true)
	return &lanes{one: transport(proxy), many: many}
}

func transport(proxy string) *http.Transport {
	tr := http.DefaultTransport.(*http.Transport).Clone()
	if proxy != "" {
		u, _ := url.Parse(proxy)
		tr.Proxy = http.ProxyURL(u)
	}
	tr.DisableCompression = true
	tr.ResponseHeaderTimeout = 45 * time.Second
	tr.MaxIdleConnsPerHost = 32
	return tr
}

func (l *lanes) RoundTrip(r *http.Request) (*http.Response, error) {
	if r.Context().Value(apartKey{}) == nil {
		return l.one.RoundTrip(r)
	}
	if _, only := l.only.Load(r.URL.Host); only {
		return l.one.RoundTrip(r)
	}
	res, err := l.many.RoundTrip(r)
	if !wantsHTTP2(res, err) {
		return res, err
	}
	if res != nil {
		res.Body.Close()
	}
	l.only.Store(r.URL.Host, true)
	return l.one.RoundTrip(r)
}

func (l *lanes) CloseIdleConnections() {
	for _, t := range []http.RoundTripper{l.one, l.many} {
		if c, ok := t.(interface{ CloseIdleConnections() }); ok {
			c.CloseIdleConnections()
		}
	}
}

func wantsHTTP2(res *http.Response, err error) bool {
	if err != nil {
		return strings.Contains(err.Error(), "no application protocol") || strings.Contains(err.Error(), "malformed HTTP response")
	}
	return res.StatusCode == http.StatusUpgradeRequired || res.StatusCode == http.StatusHTTPVersionNotSupported
}
