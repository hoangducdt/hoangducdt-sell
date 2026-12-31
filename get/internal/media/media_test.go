package media

import (
	"os"
	"path/filepath"
	"sell-get/internal/fetch"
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
