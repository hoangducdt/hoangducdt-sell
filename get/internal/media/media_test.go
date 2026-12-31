package media

import (
	"os"
	"path/filepath"
	"sell-get/internal/fetch"
	"strings"
	"testing"
)

func TestCookieFilePreservesExistingFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "cookies.txt")
	if err := os.WriteFile(path, []byte("existing"), 0600); err != nil {
		t.Fatal(err)
	}
	_, err := cookieFile(dir, fetch.File{URL: "https://example.org/file", Visit: fetch.Visit{Cookie: "a=b"}})
	data, readErr := os.ReadFile(path)
	if err == nil || readErr != nil || string(data) != "existing" {
		t.Fatal("existing cookie file must be preserved")
	}
}

func TestTheVideoToolOnlyLearnsTheSiteOfThePage(t *testing.T) {
	for _, c := range []struct{ page, want string }{{"https://news.example/story?token=secret", "--referer https://news.example/"}, {"", ""}} {
		args, err := common(fetch.File{URL: "https://cdn.example/a.m3u8", Visit: fetch.Visit{Page: c.page}}, t.TempDir())
		line := strings.Join(args, " ") + " "
		if err != nil || strings.Contains(line, "secret") || strings.Contains(line, "--referer") != (c.want != "") || !strings.Contains(line, c.want+" ") {
			t.Errorf("%q: %s (%v)", c.page, line, err)
		}
	}
}
