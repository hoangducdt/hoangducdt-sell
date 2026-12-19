package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// audit 6.159.10 F-R2-09: xdg-user-dirs-update --set put a plain file where ~/.config/user-dirs.dirs was
// a link (into the user's dotfiles): their own file stayed as it was, the link gone. The link stays now,
// what it points at is rewritten whole (a copy of it kept first).
func TestSetUserDirKeepsLink(t *testing.T) {
	if _, err := exec.LookPath("xdg-user-dirs-update"); err != nil {
		t.Skip("no xdg-user-dirs-update")
	}
	home := t.TempDir()
	cfg, dot, state := filepath.Join(home, ".config"), filepath.Join(home, "dot"), filepath.Join(home, "state")
	for _, d := range []string{cfg, dot, filepath.Join(home, "OneDrive", "Documents")} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	real := filepath.Join(dot, "user-dirs.dirs")
	old := "XDG_DESKTOP_DIR=\"$HOME/Desktop\"\nXDG_DOCUMENTS_DIR=\"$HOME/Documents\"\n"
	if err := os.WriteFile(real, []byte(old), 0o644); err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(cfg, "user-dirs.dirs")
	if err := os.Symlink("../dot/user-dirs.dirs", link); err != nil {
		t.Fatal(err)
	}
	t.Setenv("HOME", home)
	t.Setenv("XDG_CONFIG_HOME", cfg)
	env := map[string]string{"HOME": home, "XDG_CONFIG_HOME": cfg}
	set := userDirSetter(func(k string) string { return env[k] }, state)
	if err := set("DOCUMENTS", filepath.Join(home, "OneDrive", "Documents")); err != nil {
		t.Fatal(err)
	}
	if fi, err := os.Lstat(link); err != nil || fi.Mode()&os.ModeSymlink == 0 {
		t.Fatalf("the link is gone: %v %v", fi, err)
	}
	b, _ := os.ReadFile(real)
	if !strings.Contains(string(b), `XDG_DOCUMENTS_DIR="$HOME/OneDrive/Documents"`) || !strings.Contains(string(b), `XDG_DESKTOP_DIR="$HOME/Desktop"`) {
		t.Fatalf("%s", b)
	}
	if bak, _ := os.ReadFile(filepath.Join(state, "user-dirs.dirs.prev")); string(bak) != old {
		t.Fatalf("no copy of it kept: %q", bak)
	}
	if left, _ := filepath.Glob(filepath.Join(dot, ".user-dirs*")); len(left) != 0 {
		t.Fatalf("left behind: %v", left)
	}
}
