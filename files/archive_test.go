package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"sell-files/internal/paths"
)

func TestPackThenExtractWithPassword(t *testing.T) {
	if exec.Command("bwrap", "--unshare-all", "--ro-bind", "/", "/", "/usr/bin/bsdtar", "--version").Run() != nil {
		t.Skip("bwrap or bsdtar cannot run here")
	}
	r := start(t)
	defer r.in.Close()
	dir, to := t.TempDir(), t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "a b.txt"), []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	src := []string{paths.Encode(filepath.Join(dir, "a b.txt"))}
	r.ask(map[string]any{"id": 1, "op": "pack", "src": src, "dir": paths.Encode(dir), "name": "gói", "ext": ".zip", "secret": "mã"})
	m := r.until("done")
	made := m["made"].([]any)
	if len(made) != 1 {
		t.Fatalf("%v", m)
	}
	file := made[0].(map[string]any)["to"]
	if file != paths.Encode(filepath.Join(dir, "gói.zip")) {
		t.Errorf("made %v", file)
	}
	ask := map[string]any{"id": 2, "op": "extract", "src": []any{file}, "dir": paths.Encode(to)}
	r.ask(ask)
	m = r.until("done")
	failed := m["failed"].([]any)
	if len(failed) != 1 || failed[0].(map[string]any)["code"] != "password" || failed[0].(map[string]any)["path"] != file {
		t.Errorf("without a password: %v", m)
	}
	ask["id"], ask["secret"] = 3, "mã"
	r.ask(ask)
	if m = r.until("done"); len(m["made"].([]any)) != 1 || len(m["failed"].([]any)) != 0 {
		t.Errorf("with the password: %v", m)
	}
	if b, err := os.ReadFile(filepath.Join(to, "a b.txt")); err != nil || string(b) != "x" {
		t.Error(string(b), err)
	}
}
