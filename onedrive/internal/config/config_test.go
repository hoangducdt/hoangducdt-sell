package config

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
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

func write(t *testing.T, s string) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), "onedrive.json")
	if err := os.WriteFile(p, []byte(s), 0o600); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestLoad(t *testing.T) {
	c, err := Load(write(t, `{"clientId":" 00000000-0000-0000-0000-0000000000ab ","http11":true,"ipv4Only":true,"later":1}`))
	if err != nil || c.ClientID != "00000000-0000-0000-0000-0000000000ab" || !c.HTTP11 || !c.IPv4Only {
		t.Fatalf("%+v %v", c, err)
	}
	if _, err := Load(filepath.Join(t.TempDir(), "none.json")); !errors.Is(err, ErrNoConfig) {
		t.Fatalf("missing file: %v", err)
	}
	if _, err := Load(write(t, `{"http11":true}`)); !errors.Is(err, ErrNoClientID) {
		t.Fatalf("no client ID: %v", err)
	}
	if _, err := Load(write(t, `{"clientId":"https://portal.example/app"}`)); err == nil || !strings.Contains(err.Error(), "GUID") {
		t.Fatalf("not a GUID: %v", err)
	}
	if _, err := Load(write(t, `{`)); err == nil {
		t.Fatal("broken JSON: want an error")
	}
}
