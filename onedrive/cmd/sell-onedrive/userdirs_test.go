package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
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

// audit 6.160.8 R3b-H2 / N3: the two drives' daemons read, changed and renamed user-dirs.dirs with no lock
// between them — at login, both backing up, one folder lost (36–39 / 40 in the rerun): it pointed back at
// $HOME, new files no longer sent, nothing said. One lock file for both now, over the whole change.
func TestConcurrentSetUserDirFromTwoProcesses(t *testing.T) {
	if _, err := exec.LookPath("xdg-user-dirs-update"); err != nil {
		t.Skip("no xdg-user-dirs-update")
	}
	home := t.TempDir()
	cfg := filepath.Join(home, ".config")
	if err := os.MkdirAll(cfg, 0o755); err != nil {
		t.Fatal(err)
	}
	// (the child reads HOME / XDG_CONFIG_HOME from the env it is given — the getenv here — not this process's)
	env := map[string]string{"HOME": home, "XDG_CONFIG_HOME": cfg}
	getenv := func(k string) string { return env[k] }
	one := userDirSetter(getenv, filepath.Join(home, "state/hoangducdt/onedrive"))
	two := userDirSetter(getenv, filepath.Join(home, "state/hoangducdt/gdrive"))
	lost := 0
	for i := 0; i < 15; i++ {
		a, b := filepath.Join(home, "OneDrive", "Documents"+strconv.Itoa(i)), filepath.Join(home, "GoogleDrive", "Pictures"+strconv.Itoa(i))
		errs := make(chan error, 2)
		go func() { errs <- one("DOCUMENTS", a) }()
		go func() { errs <- two("PICTURES", b) }()
		for range 2 {
			if err := <-errs; err != nil {
				t.Fatal(err)
			}
		}
		s, _ := os.ReadFile(filepath.Join(cfg, "user-dirs.dirs"))
		if !strings.Contains(string(s), "Documents"+strconv.Itoa(i)+`"`) || !strings.Contains(string(s), "Pictures"+strconv.Itoa(i)+`"`) {
			lost++
		}
	}
	if lost > 0 {
		t.Fatalf("a change lost in %d / 15 rounds", lost)
	}
}
