package queue

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"sell-get/internal/fetch"
)

var visit = fetch.Visit{Page: "http://news.example/story?token=secret", Agent: "Browser/1", Cookie: "session=secret"}

func gated(t *testing.T) (*httptest.Server, string, *Queue) {
	h := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Cookie") != visit.Cookie || r.Header.Get("Referer") != "http://news.example/" || r.Header.Get("User-Agent") != visit.Agent {
			w.WriteHeader(403)
			return
		}
		w.Write([]byte("picture"))
	}))
	path := filepath.Join(t.TempDir(), "jobs.json")
	q := open(t, path, t.TempDir())
	t.Cleanup(func() { q.Close(); h.Close() })
	return h, path, q
}

func TestAFileBehindALoginIsFetchedAsTheBrowserWould(t *testing.T) {
	h, path, q := gated(t)
	id, err := q.AddFrom(h.URL+"/a.jpg", "", "", "", visit)
	if err != nil {
		t.Fatal(err)
	}
	until(t, "done", func() bool { return state(q, id) == Done })
	q.Save()
	raw, err := os.ReadFile(path)
	if err != nil || strings.Contains(string(raw), "secret") {
		t.Fatal("the cookie outlived the download", err)
	}
}

func TestTheCookieIsNeverShown(t *testing.T) {
	h, _, q := gated(t)
	q.Set(func(s *Settings) { s.Active = 1 })
	other := visit
	other.Agent = "Other/1"
	id, err := q.AddFrom(h.URL+"/a.jpg", "", "", "", other)
	if err != nil {
		t.Fatal(err)
	}
	until(t, "failed", func() bool { return state(q, id) == Failed })
	jobs, _ := q.List()
	raw, _ := json.Marshal(jobs)
	if strings.Contains(string(raw), "secret") {
		t.Fatal(string(raw))
	}
}

func TestAnotherSiteDoesNotGetTheCookie(t *testing.T) {
	got := make(chan string, 1)
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got <- r.Header.Get("Cookie")
		w.Write([]byte("x"))
	}))
	defer other.Close()
	h, _, q := gated(t)
	wrong := visit
	wrong.Agent = "Other/1"
	id, _ := q.AddFrom(h.URL+"/a.jpg", "", "", "", wrong)
	until(t, "failed", func() bool { return state(q, id) == Failed })
	if err := q.Relink(id, strings.Replace(other.URL, "127.0.0.1", "localhost", 1)+"/a.jpg"); err != nil {
		t.Fatal(err)
	}
	if c := <-got; c != "" {
		t.Fatal(c)
	}
}

func TestAVisitThatWouldBreakTheRequestIsRefused(t *testing.T) {
	_, _, q := gated(t)
	for _, v := range []fetch.Visit{{Cookie: "a=b\r\nHost: x"}, {Agent: "a\nb"}, {Page: "file:///etc/passwd"}, {Cookie: strings.Repeat("a", 70<<10)}} {
		if _, err := q.AddFrom("https://a.example/f", "", "", "", v); err != ErrVisit {
			t.Fatal(v.Page, err)
		}
	}
}
