package config

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func env(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

func TestDefaultPaths(t *testing.T) {
	p, err := DefaultPaths(env(map[string]string{"HOME": "/home/u"}))
	if err != nil {
		t.Fatal(err)
	}
	if p.ConfigFile != "/home/u/.config/hoangducdt/onedrive.json" || p.StateDir != "/home/u/.local/state/hoangducdt/onedrive" ||
		p.CacheDir != "/home/u/.cache/hoangducdt/onedrive" || p.TokenFile() != "/home/u/.local/state/hoangducdt/onedrive/token.json" {
		t.Fatalf("%+v", p)
	}
	p, _ = DefaultPaths(env(map[string]string{"HOME": "/home/u", "XDG_CONFIG_HOME": "/x/cfg", "XDG_STATE_HOME": "rel", "XDG_CACHE_HOME": "/x/cache"}))
	if p.ConfigFile != "/x/cfg/hoangducdt/onedrive.json" || p.StateDir != "/home/u/.local/state/hoangducdt/onedrive" || p.CacheDir != "/x/cache/hoangducdt/onedrive" {
		t.Fatalf("XDG (a relative value is ignored): %+v", p)
	}
	if _, err := DefaultPaths(env(nil)); err == nil {
		t.Fatal("no HOME, no XDG: want an error")
	}
}

// Two accounts share no file but the user's own user-dirs.dirs.
func TestPathsOfAccountsApart(t *testing.T) {
	e := env(map[string]string{"HOME": "/home/u"})
	a, _ := PathsOf(e, OneDrive)
	b, err := PathsOf(e, "gdrive")
	if err != nil {
		t.Fatal(err)
	}
	if d, _ := DefaultPaths(e); d != a {
		t.Fatalf("%+v: OneDrive's files moved", d)
	}
	for _, p := range [][2]string{{a.ConfigFile, b.ConfigFile}, {a.StateDir, b.StateDir}, {a.FilesDir, b.FilesDir}, {a.CacheDir, b.CacheDir}, {a.TokenFile(), b.TokenFile()}} {
		if p[0] == p[1] {
			t.Fatalf("%s: shared", p[0])
		}
	}
}

func write(t *testing.T, s string) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), "onedrive.json")
	if err := os.WriteFile(p, []byte(s), 0o600); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestLoad(t *testing.T) {
	c, err := Load(write(t, `{"clientId":" 00000000-0000-0000-0000-0000000000ab ","http11":true,"ipv4Only":true,"later":1}`), OneDrive)
	if err != nil || c.ClientID != "00000000-0000-0000-0000-0000000000ab" || !c.HTTP11 || !c.IPv4Only {
		t.Fatalf("%+v %v", c, err)
	}
	if c.CacheLimit() != 20<<30 || c.KeepDeleted() != 7*24*time.Hour {
		t.Fatal("defaults")
	}
	c2, _ := Load(write(t, `{"clientId":"00000000-0000-0000-0000-0000000000ab","cacheLimitGB":0.5,"keepDeletedDays":1}`), OneDrive)
	if c2.CacheLimit() != 512<<20 || c2.KeepDeleted() != 24*time.Hour {
		t.Fatalf("%+v", c2)
	}
	// no file, or no clientId in it: the built-in app registration (nothing for the user to set up)
	if c, err := Load(filepath.Join(t.TempDir(), "none.json"), OneDrive); err != nil || c.ClientID != DefaultClientID || c.CacheLimit() != 20<<30 {
		t.Fatalf("missing file: %+v %v", c, err)
	}
	if c, err := Load(write(t, `{"http11":true}`), OneDrive); err != nil || c.ClientID != DefaultClientID || !c.HTTP11 {
		t.Fatalf("no client ID: %+v %v", c, err)
	}
	if !guid.MatchString(DefaultClientID) {
		t.Fatal("DefaultClientID is not a GUID")
	}
	if _, err := Load(write(t, `{"clientId":"https://portal.example/app"}`), OneDrive); err == nil || !strings.Contains(err.Error(), "GUID") {
		t.Fatalf("not a GUID: %v", err)
	}
	if _, err := Load(write(t, `{`), OneDrive); err == nil {
		t.Fatal("broken JSON: want an error")
	}
}

func TestMountDir(t *testing.T) {
	for _, c := range []struct{ v, want string }{
		{"", "/home/u/OneDrive"},
		{"~/Mây/OneDrive", "/home/u/Mây/OneDrive"},
		{"/mnt/data/OneDrive/", "/mnt/data/OneDrive"},
		{"Cloud", "/home/u/Cloud"},
	} {
		d, _ := Load(filepath.Join(t.TempDir(), "none.json"), OneDrive)
		d.MountDir = c.v
		if got := d.Mount("/home/u"); got != c.want {
			t.Errorf("%q → %q, want %q", c.v, got, c.want)
		}
	}
	if d, _ := Load(filepath.Join(t.TempDir(), "none.json"), GDrive); d.Mount("/home/u") != "/home/u/GoogleDrive" {
		t.Errorf("Google Drive at %q", d.Mount("/home/u"))
	}
}

func TestSpeedLimits(t *testing.T) {
	f := filepath.Join(t.TempDir(), "onedrive.json")
	if err := os.WriteFile(f, []byte(`{"uploadKBps": 512, "downloadKBps": 2048}`), 0o600); err != nil {
		t.Fatal(err)
	}
	c, err := Load(f, OneDrive)
	if err != nil || c.UploadKBps != 512 || c.DownloadKBps != 2048 {
		t.Fatalf("%+v %v", c, err)
	}
}

// audit 6.159.10 F-R2-08: the file contents — the only copy of what is not sent yet among them — were under
// ~/.cache, which cache cleaners empty (and some keep in memory). They are with the daemon's state now.
func TestDirtyContentNotUnderCacheDir(t *testing.T) {
	p, err := DefaultPaths(env(map[string]string{"HOME": "/home/u"}))
	if err != nil {
		t.Fatal(err)
	}
	if q, _ := DefaultPaths(env(map[string]string{"HOME": "/home/u", "XDG_CONFIG_HOME": "/x/cfg"})); q.UserDirsFile != "/x/cfg/user-dirs.dirs" || p.UserDirsFile != "/home/u/.config/user-dirs.dirs" {
		t.Fatalf("user-dirs.dirs: %+v %+v", p, q)
	}
	if p.FilesDir != "/home/u/.local/state/hoangducdt/onedrive/files" || strings.HasPrefix(p.FilesDir, "/home/u/.cache") {
		t.Fatalf("%+v", p)
	}
}
