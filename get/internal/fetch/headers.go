package fetch

import (
	"context"
	"net/http"
	"slices"
	"strings"
)

const tokenMarks = "!#$%&'*+-.^_`|~"

var ownHeaders = []string{"Accept-Encoding", "Connection", "Content-Length", "Content-Encoding", "Cookie", "Expect", "Host", "If-Range", "Keep-Alive",
	"Proxy-Authorization", "Proxy-Connection", "Range", "Referer", "Te", "Trailer", "Transfer-Encoding", "Upgrade", "User-Agent"}

func notToken(r rune) bool {
	return (r < '0' || r > '9') && (r < 'A' || r > 'Z') && (r < 'a' || r > 'z') && !strings.ContainsRune(tokenMarks, r)
}

func control(r rune) bool { return r < ' ' || r == 0x7f }

const mostHeaders = 40

func headerLine(line string) (name, value string, ok bool) {
	name, value, ok = strings.Cut(line, ":")
	name, value = http.CanonicalHeaderKey(strings.TrimSpace(name)), strings.TrimSpace(value)
	return name, value, ok && name != "" && !strings.ContainsFunc(name, notToken) && !strings.ContainsFunc(value, control) && !slices.Contains(ownHeaders, name)
}

func validHeaders(text string) bool {
	lines := strings.Split(text, "\n")
	if text == "" {
		return true
	}
	if len(text) > 64<<10 || len(lines) > mostHeaders {
		return false
	}
	return !slices.ContainsFunc(lines, func(line string) bool { _, _, ok := headerLine(line); return !ok })
}

type typedHeaders struct{}

func withHeaders(r *http.Request, text string) *http.Request {
	if text == "" {
		return r
	}
	var names []string
	for line := range strings.SplitSeq(text, "\n") {
		if name, value, ok := headerLine(line); ok {
			r.Header.Add(name, value)
			names = append(names, name)
		}
	}
	return r.WithContext(context.WithValue(r.Context(), typedHeaders{}, names))
}

func keepHeadersHome(r, first *http.Request) {
	if r.URL.Scheme == first.URL.Scheme && strings.EqualFold(r.URL.Host, first.URL.Host) {
		return
	}
	names, _ := r.Context().Value(typedHeaders{}).([]string)
	for _, name := range names {
		r.Header.Del(name)
	}
}
