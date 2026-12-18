package main

import (
	"bytes"
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"sell-onedrive/internal/graphtest"
	"sell-onedrive/internal/quickxor"
)

type harness struct {
	home           string
	srv            *graphtest.Server
	stdout, stderr bytes.Buffer
}

func newHarness(t *testing.T) *harness {
	h := &harness{home: t.TempDir(), srv: graphtest.New(t)}
	return h
}

func (h *harness) run(args ...string) int {
	h.stdout.Reset()
	h.stderr.Reset()
	return run(context.Background(), args, env{
		getenv: func(k string) string {
			if k == "HOME" {
				return h.home
			}
			return ""
		},
		stdout: &h.stdout, stderr: &h.stderr,
		authority: h.srv.AuthorityURL(), graphURL: h.srv.GraphURL(), http: h.srv.Client(), instant: true,
	})
}

func (h *harness) writeConfig(t *testing.T, s string) {
	p := filepath.Join(h.home, ".config", "hoangducdt", "onedrive.json")
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(s), 0o600); err != nil {
		t.Fatal(err)
	}
}

func TestLoginStatusLogout(t *testing.T) {
	h := newHarness(t)
	if code := h.run("status"); code != 1 || !strings.Contains(h.stdout.String(), `"no-config"`) {
		t.Fatalf("no config: %d %s", code, h.stdout.String())
	}
	h.writeConfig(t, `{"clientId":"`+h.srv.ClientID+`"}`)
	if code := h.run("status"); code != 3 || !strings.Contains(h.stdout.String(), `"need-login"`) {
		t.Fatalf("before login: %d %s", code, h.stdout.String())
	}
	if code := h.run("login"); code != 0 || !strings.Contains(h.stderr.String(), h.srv.UserCode) {
		t.Fatalf("login: %d %s", code, h.stderr.String())
	}
	tok := filepath.Join(h.home, ".local", "state", "hoangducdt", "onedrive", "token.json")
	if fi, err := os.Stat(tok); err != nil || fi.Mode().Perm() != 0o600 {
		t.Fatalf("token file: %v %v", fi, err)
	}
	if code := h.run("status"); code != 0 || !strings.Contains(h.stdout.String(), `"driveType":"personal"`) ||
		!strings.Contains(h.stdout.String(), `"total":1099511627776`) {
		t.Fatalf("status: %d %s %s", code, h.stdout.String(), h.stderr.String())
	}
	h.srv.NewDrive("0A1B2C3D4E5F6071").AddFile("0A1B2C3D4E5F6071!101", "a.txt", "abc")
	if code := h.run("sync"); code != 0 || !strings.Contains(h.stdout.String(), `"files":1`) || !strings.Contains(h.stdout.String(), `"bytes":3`) {
		t.Fatalf("sync: %d %s %s", code, h.stdout.String(), h.stderr.String())
	}
	if fi, err := os.Stat(filepath.Join(h.home, ".local", "state", "hoangducdt", "onedrive", "onedrive.db")); err != nil || fi.Mode().Perm() != 0o600 {
		t.Fatalf("database: %v %v", fi, err)
	}
	if code := h.run("logout"); code != 0 {
		t.Fatal("logout")
	}
	if _, err := os.Stat(tok); !os.IsNotExist(err) {
		t.Fatal("logout left the token")
	}
	h.srv.Close()
	h.srv2offline(t)
}

// with a login but no network: "offline", not an error and not "need-login"
func (h *harness) srv2offline(t *testing.T) {
	tok := filepath.Join(h.home, ".local", "state", "hoangducdt", "onedrive", "token.json")
	_ = os.MkdirAll(filepath.Dir(tok), 0o700)
	_ = os.WriteFile(tok, []byte(`{"access_token":"a","refresh_token":"r","expiry":"2000-01-01T00:00:00Z"}`), 0o600)
	if code := h.run("status"); code != 4 || !strings.Contains(h.stdout.String(), `"offline"`) {
		t.Fatalf("offline: %d %s %s", code, h.stdout.String(), h.stderr.String())
	}
}

func TestQuickxorAndUsage(t *testing.T) {
	h := newHarness(t)
	p := filepath.Join(h.home, "f.bin")
	data := bytes.Repeat([]byte("sell"), 1000)
	_ = os.WriteFile(p, data, 0o600)
	if code := h.run("quickxor", p); code != 0 || strings.TrimSpace(h.stdout.String()) != quickxor.Sum(data) {
		t.Fatalf("quickxor: %d %q", code, h.stdout.String())
	}
	if code := h.run("quickxor", filepath.Join(h.home, "none")); code != 1 {
		t.Fatal("missing file")
	}
	for _, args := range [][]string{nil, {"bogus"}, {"quickxor"}} {
		if code := h.run(args...); code != 2 || !strings.Contains(h.stderr.String(), "usage") {
			t.Fatalf("%v: %d", args, code)
		}
	}
	if code := h.run("--help"); code != 0 {
		t.Fatal("help")
	}
}
