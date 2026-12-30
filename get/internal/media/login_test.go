package media

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

const madeUpProfile = `import sqlite3, sys, time
db = sqlite3.connect(sys.argv[1])
db.execute("PRAGMA user_version = 16")
db.execute("CREATE TABLE moz_cookies (id INTEGER PRIMARY KEY, originAttributes TEXT DEFAULT '', name TEXT, value TEXT, host TEXT, path TEXT, expiry INTEGER, lastAccessed INTEGER, creationTime INTEGER, isSecure INTEGER, isHttpOnly INTEGER)")
later = (int(time.time()) + 86400) * 1000
for name, value, host, path, safe in [("sid", "abc", ".example.org", "/", 0), ("only", "x", "other.net", "/", 0), ("deep", "y", ".example.org", "/admin", 0), ("https", "z", ".example.org", "/", 1)]:
    db.execute("INSERT INTO moz_cookies (name, value, host, path, expiry, isSecure, isHttpOnly) VALUES (?, ?, ?, ?, ?, ?, 0)", (name, value, host, path, later, safe))
db.commit()`

func TestTheBrowserSignInIsSentToItsOwnSiteOnly(t *testing.T) {
	if _, err := exec.LookPath(Engine); err != nil {
		t.Skip("yt-dlp is not installed")
	}
	home := t.TempDir()
	profile := filepath.Join(home, ".mozilla", "firefox", "thu.default-release")
	if err := os.MkdirAll(profile, 0o700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("HOME", home)
	t.Setenv("XDG_CONFIG_HOME", filepath.Join(home, ".config"))
	if out, err := exec.Command("python3", "-I", "-c", madeUpProfile, filepath.Join(profile, "cookies.sqlite")).CombinedOutput(); err != nil {
		t.Fatal(string(out))
	}
	for link, want := range map[string]string{
		"http://files.example.org/a.zip":  "sid=abc",
		"https://files.example.org/a.zip": "sid=abc; https=z",
	} {
		got, err := LoginCookie(context.Background(), "firefox", link)
		if err != nil || got != want {
			t.Errorf("%s: %q %v", link, got, err)
		}
	}
	for browser, link := range map[string]string{"firefox": "https://nowhere.test/a.zip", "netscape": "https://files.example.org/a.zip", "": "https://files.example.org/a.zip", "firefox:/etc": "https://files.example.org/a.zip"} {
		if got, err := LoginCookie(context.Background(), browser, link); !errors.Is(err, ErrLogin) {
			t.Errorf("%s %s: %q %v", browser, link, got, err)
		}
	}
}
