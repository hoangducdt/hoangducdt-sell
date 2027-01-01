package fetch

import (
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

const sharedCookies = "example.com\t/files\t\tdeep=3\nexample.com\t/\t\tshared=2\nexample.com\t/\t1\tsafe=4"

func TestCookiesFollowARedirectOnlyWhereTheBrowserWouldSendThem(t *testing.T) {
	seen := make(chan string, 1)
	var next string
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/get" {
			http.Redirect(w, r, next, http.StatusFound)
			return
		}
		if r.URL.Path == "/back" {
			http.Redirect(w, r, "http://www.example.com/a", http.StatusFound)
			return
		}
		seen <- r.Header.Get("Cookie")
	}))
	defer s.Close()
	client := NewClient()
	dial := func(ctx context.Context, network, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, network, s.Listener.Addr().String())
	}
	for _, tr := range []http.RoundTripper{client.Transport.(*lanes).one, client.Transport.(*lanes).many} {
		tr.(*http.Transport).DialContext = dial
	}
	all := "own=1; shared=2"
	ownCookies := "=www.example.com\t/private\t\troom=5\n=www.example.com\t/\t1\tsafe=4\n=www.example.com\t/\t\town=1\nexample.com\t/\t\tshared=2"
	for _, c := range []struct{ to, shared, want string }{
		{"http://www.example.com/a", sharedCookies, all},
		{"http://WWW.example.com:8080/a", sharedCookies, all},
		{"http://dl.www.example.com/a", "", ""},
		{"http://dl.www.example.com/a", sharedCookies, "shared=2"},
		{"http://cdn.example.com/files/a", sharedCookies, "deep=3; shared=2"},
		{"http://cdn.example.com/files2/a", sharedCookies, "shared=2"},
		{"http://notexample.com/a", sharedCookies, ""},
		{"http://other.example/a", sharedCookies, ""},
		{"http://other.example/back", sharedCookies, all},
		{"http://www.example.com/private/b", ownCookies, "own=1; room=5; shared=2"},
		{"http://www.example.com/privately", ownCookies, "own=1; shared=2"},
		{"http://dl.www.example.com/private/b", ownCookies, "shared=2"},
	} {
		next = c.to
		line := all
		if c.shared == ownCookies {
			line = "own=1; room=5; safe=4; shared=2"
		}
		task := NewTask(File{URL: "http://www.example.com/get", Visit: Visit{Cookie: line, Shared: c.shared}}, client, &Bucket{}, Tuning{}, func() {})
		res, err := task.ask(context.Background(), -1, 0, false)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if got := <-seen; got != c.want {
			t.Errorf("%s: cookies %q, want %q", c.to, got, c.want)
		}
	}
}

func TestSharedCookiesAreChecked(t *testing.T) {
	for _, bad := range []string{"=\t/\t\ta=b", "example.com\t/\ta=b", "\t/\t\ta=b", "example.com\t/\t\ta=b\r", "example.com\t/\t\ta", "example.com\t/\t\ta=b\tc", strings.Repeat("a", 70<<10)} {
		if (Visit{Shared: bad}).Valid() {
			t.Errorf("accepted %.40q", bad)
		}
	}
	if !(Visit{Shared: sharedCookies}).Valid() || !(Visit{}).Valid() {
		t.Error("refused a good list")
	}
}
