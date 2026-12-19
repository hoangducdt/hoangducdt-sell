package daemon

import (
	"os"
	"path/filepath"
	"testing"
)

// audit 6.159.10 R3-8: the daemon read $HOME/.config/user-dirs.dirs while xdg-user-dirs (and the user) keep
// it under $XDG_CONFIG_HOME — the folders it showed and backed up were not the user's.
func TestUserDirsHonoursXDGConfigHome(t *testing.T) {
	home, cfgHome := t.TempDir(), t.TempDir()
	_ = os.MkdirAll(filepath.Join(home, ".config"), 0o755)
	_ = os.WriteFile(filepath.Join(home, ".config", "user-dirs.dirs"), []byte("XDG_DOCUMENTS_DIR=\"$HOME/Wrong\"\n"), 0o644)
	_ = os.WriteFile(filepath.Join(cfgHome, "user-dirs.dirs"), []byte("XDG_DOCUMENTS_DIR=\"$HOME/Docs\"\n"), 0o644)
	d := &Daemon{Home: home, UserDirsFile: filepath.Join(cfgHome, "user-dirs.dirs")}
	if got := d.userDirs()["DOCUMENTS"]; got != filepath.Join(home, "Docs") {
		t.Fatalf("%q", got)
	}
	d = &Daemon{Home: home} // (none given: the XDG default)
	if got := d.userDirs()["DOCUMENTS"]; got != filepath.Join(home, "Wrong") {
		t.Fatalf("default: %q", got)
	}
}
