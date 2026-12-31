package fetch

import (
	"context"
	"net/http"
	"net/url"
	"slices"
	"strings"
)

type sharedCookie struct {
	domain, path, pair string
	secure, own        bool
}

func readShared(text string) (list []sharedCookie, ok bool) {
	if text == "" {
		return nil, true
	}
	if len(text) > 64<<10 {
		return nil, false
	}
	for line := range strings.SplitSeq(text, "\n") {
		p := strings.Split(line, "\t")
		if strings.ContainsFunc(strings.ReplaceAll(line, "\t", ""), control) || len(p) != 4 || p[0] == "" || !strings.HasPrefix(p[1], "/") || !strings.Contains(p[3], "=") {
			return nil, false
		}
		domain, own := strings.CutPrefix(strings.ToLower(p[0]), "=")
		if domain == "" {
			return nil, false
		}
		list = append(list, sharedCookie{domain: domain, own: own, path: p[1], secure: p[2] != "", pair: p[3]})
	}
	return list, true
}

func (c sharedCookie) goesTo(u *url.URL) bool {
	host, path := strings.ToLower(u.Hostname()), u.EscapedPath()
	inside := path == c.path || strings.HasPrefix(path, c.path) && (strings.HasSuffix(c.path, "/") || path[len(c.path)] == '/') || c.path == "/"
	return inside && (host == c.domain || !c.own && strings.HasSuffix(host, "."+c.domain)) && (!c.secure || u.Scheme == "https")
}

type sharedKey struct{}

func withCookies(r *http.Request, v Visit) *http.Request {
	if v.Cookie != "" {
		r.Header.Set("Cookie", v.Cookie)
	}
	return r.WithContext(context.WithValue(r.Context(), sharedKey{}, v.Shared))
}

func stillAllowed(line string, list []sharedCookie, u *url.URL) string {
	allowed := map[string]bool{}
	for _, c := range list {
		allowed[c.pair] = allowed[c.pair] || c.goesTo(u)
	}
	return strings.Join(slices.DeleteFunc(strings.Split(line, "; "), func(pair string) bool {
		ok, known := allowed[pair]
		return known && !ok
	}), "; ")
}

func scopeCookies(r, first *http.Request) {
	text, _ := r.Context().Value(sharedKey{}).(string)
	list, _ := readShared(text)
	line := ""
	if strings.EqualFold(r.URL.Hostname(), first.URL.Hostname()) {
		line = stillAllowed(first.Header.Get("Cookie"), list, r.URL)
	} else {
		var pairs []string
		for _, c := range list {
			if c.goesTo(r.URL) {
				pairs = append(pairs, c.pair)
			}
		}
		line = strings.Join(pairs, "; ")
	}
	if line == "" {
		r.Header.Del("Cookie")
	} else {
		r.Header.Set("Cookie", line)
	}
}
