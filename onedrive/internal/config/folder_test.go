package config

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"sell-onedrive/internal/place"
)

func TestSetMountDir(t *testing.T) {
	home := t.TempDir()
	disk := t.TempDir()
	getenv := func(k string) string { return map[string]string{"HOME": home}[k] }
	file := func(a string) string { p, _ := PathsOf(getenv, a); return p.ConfigFile }
	mount := func(a string) string {
		c, err := Load(file(a), a)
		if err != nil {
			t.Fatal(err)
		}
		return c.Mount(home)
	}
	ok := func(a, dir, want string) {
		t.Helper()
		if err := SetMountDir(getenv, a, dir); err != nil {
			t.Fatal(err)
		}
		if got := mount(a); got != want {
			t.Fatalf("%s: %s, want %s", a, got, want)
		}
	}
	ok(OneDrive, "", home+"/OneDrive")
	if err := os.WriteFile(file(OneDrive), []byte(`{"uploadKBps": 5}`), 0o600); err != nil {
		t.Fatal(err)
	}
	ok(OneDrive, disk+"/One/", disk+"/One")
	if b, _ := os.ReadFile(file(OneDrive)); !strings.Contains(string(b), `"uploadKBps": 5`) {
		t.Fatalf("the other keys: %s", b)
	}
	ok(GDrive, "~/Mây/G", home+"/Mây/G")
	full := filepath.Join(disk, "full")
	if err := os.MkdirAll(filepath.Join(full, "x"), 0o755); err != nil {
		t.Fatal(err)
	}
	// (audit 6.160.8 R1-03: with "..", and the other drive's hidden contents beside its folder)
	for _, bad := range []string{"rel/dir", "/", home, filepath.Dir(home), disk + "/One", disk + "/One/in", disk, full,
		disk + "/x/../One/in", disk + "/.One-data", disk + "/.One-data/g"} {
		if err := SetMountDir(getenv, GDrive, bad); err == nil {
			t.Errorf("%s was taken", bad)
		}
	}
	if got := mount(GDrive); got != home+"/Mây/G" {
		t.Fatalf("a refused one changed it: %s", got)
	}
	ok(GDrive, "", home+"/GoogleDrive")
	if err := os.WriteFile(file(GDrive), []byte(`{"a":`), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := SetMountDir(getenv, GDrive, disk+"/G"); err == nil {
		t.Fatal("a broken file was written over")
	}
}

// audit 6.160.8 R1-19: the file written anew with 0644 whatever it had (kept 0600 by its owner: made readable
// by others), and through a symlink onto another file system written in place (a failure midway: half a
// file). Its mode kept; the new one made beside the file the link points at, then renamed over it.
func TestKeepConfigPermissions(t *testing.T) {
	home, dots := t.TempDir(), t.TempDir()
	getenv := func(k string) string { return map[string]string{"HOME": home}[k] }
	p, _ := PathsOf(getenv, GDrive)
	real := filepath.Join(dots, "gdrive.json")
	if err := os.WriteFile(real, []byte("{}\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	_ = os.MkdirAll(filepath.Dir(p.ConfigFile), 0o755)
	if err := os.Symlink(real, p.ConfigFile); err != nil {
		t.Fatal(err)
	}
	if err := SetMountDir(getenv, GDrive, filepath.Join(home, "Drive")); err != nil {
		t.Fatal(err)
	}
	if fi, err := os.Stat(real); err != nil || fi.Mode().Perm() != 0o600 {
		t.Fatalf("%v %v", fi.Mode(), err)
	}
	if fi, err := os.Lstat(p.ConfigFile); err != nil || fi.Mode()&os.ModeSymlink == 0 {
		t.Fatal("the link was replaced by a file")
	}
	if ents, _ := os.ReadDir(filepath.Dir(p.ConfigFile)); len(ents) != 1 {
		t.Fatalf("%d entries left beside the link", len(ents))
	}
}

// audit 6.160.8 N1: a folder inside a drive's downloaded files (marked: the other drive's left at their default
// place or on an old disk, a copy being made) is refused — moved or reset, they were removed through it.
func TestFolderInsideOtherDrivesContentsRefused(t *testing.T) {
	home := t.TempDir()
	getenv := func(k string) string { return map[string]string{"HOME": home}[k] }
	files := filepath.Join(home, ".local/state/hoangducdt/gdrive/files")
	if err := os.MkdirAll(files, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(files, place.MarkName), []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	for _, d := range []string{files + "/x", files + "/a/b/OneDrive", files} {
		if err := SetMountDir(getenv, OneDrive, d); err == nil {
			t.Fatalf("%s: taken", d)
		}
	}
	if err := SetMountDir(getenv, OneDrive, filepath.Join(home, "Cloud")); err != nil {
		t.Fatal(err)
	}
}

// audit 6.160.8 R3b-L1: the other drive's folder written through a link is the same folder.
func TestSetMountDirRejectsSymlinkAlias(t *testing.T) {
	home := t.TempDir()
	disk := t.TempDir()
	getenv := func(k string) string { return map[string]string{"HOME": home}[k] }
	if err := os.Symlink(disk, filepath.Join(home, "Data")); err != nil {
		t.Fatal(err)
	}
	if err := SetMountDir(getenv, OneDrive, filepath.Join(disk, "Cloud")); err != nil {
		t.Fatal(err)
	}
	for _, d := range []string{"Data/Cloud", "Data/Cloud/x", "Data/.Cloud-data/y"} {
		if err := SetMountDir(getenv, GDrive, filepath.Join(home, d)); err == nil {
			t.Fatalf("%s: the other drive's folder taken through a link", d)
		}
	}
	if err := SetMountDir(getenv, GDrive, filepath.Join(home, "Data/G")); err != nil {
		t.Fatal(err)
	}
}

// audit 6.160.8.10 F6: a folder that is a link (its last name): kept as named, fusermount3 refused to mount
// over it without root, and one mounted (root, a namespace) went around the check of what it is inside. The
// folder kept is the one it really is; inside a drive's data by its real name: refused.
func TestMountDirSymlinkResolved(t *testing.T) {
	home := t.TempDir()
	disk := t.TempDir()
	getenv := func(k string) string { return map[string]string{"HOME": home}[k] }
	if err := os.Mkdir(filepath.Join(disk, "Cloud"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(disk, "Cloud"), filepath.Join(home, "Cloud")); err != nil {
		t.Fatal(err)
	}
	if err := SetMountDir(getenv, OneDrive, filepath.Join(home, "Cloud")); err != nil {
		t.Fatal(err)
	}
	p, _ := PathsOf(getenv, OneDrive)
	c, err := Load(p.ConfigFile, OneDrive)
	if err != nil {
		t.Fatal(err)
	}
	real, _ := filepath.EvalSymlinks(filepath.Join(disk, "Cloud"))
	if got := c.Mount(home); got != real {
		t.Fatalf("kept %s, not the folder it is (%s)", got, real)
	}
	data := filepath.Join(disk, ".G-data")
	if err := os.MkdirAll(filepath.Join(data, "files"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(data, ".sell-place"), []byte("gdrive:x\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(data, "files"), filepath.Join(home, "G")); err != nil {
		t.Fatal(err)
	}
	if err := SetMountDir(getenv, OneDrive, filepath.Join(home, "G")); err == nil {
		t.Fatal("taken: a link into a drive's data")
	}
}
