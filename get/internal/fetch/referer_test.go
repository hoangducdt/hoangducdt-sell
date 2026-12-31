package fetch

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestAnotherSiteOnlyLearnsWhichSiteTheLinkCameFrom(t *testing.T) {
	for _, c := range []struct{ page, link, want string }{
		{"https://news.example/story?token=secret#part", "https://news.example/a.zip", "https://news.example/story?token=secret"},
		{"https://news.example/story?token=secret", "https://cdn.example/a.zip", "https://news.example/"},
		{"https://news.example:8443/story", "https://news.example/a.zip", "https://news.example:8443/"},
		{"https://me:pass@news.example/story", "https://cdn.example/a.zip", "https://news.example/"},
		{"https://me:pass@news.example/story", "https://news.example/a.zip", "https://news.example/story"},
		{"https://news.example/story", "http://news.example/a.zip", ""},
		{"http://news.example/story?x=1", "https://cdn.example/a.zip", "http://news.example/"},
		{"", "https://cdn.example/a.zip", ""},
	} {
		if got := Referer(c.page, c.link); got != c.want {
			t.Errorf("%s -> %s: %q, want %q", c.page, c.link, got, c.want)
		}
	}
}

func TestARedirectDoesNotTellTheNextSiteTheWholeAddress(t *testing.T) {
	seen := make(chan string, 1)
	far := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { seen <- r.Header.Get("Referer") }))
	defer far.Close()
	near := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { http.Redirect(w, r, far.URL, http.StatusFound) }))
	defer near.Close()
	for _, c := range []struct{ page, want string }{{"", ""}, {near.URL + "/story?token=secret", near.URL + "/"}} {
		task := NewTask(File{URL: near.URL + "/get?key=secret", Visit: Visit{Page: c.page}}, NewClient(), &Bucket{}, Tuning{}, func() {})
		res, err := task.ask(context.Background(), -1, 0, false)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if got := <-seen; got != c.want || strings.Contains(got, "secret") {
			t.Errorf("page %q: the next site saw %q, want %q", c.page, got, c.want)
		}
	}
}
