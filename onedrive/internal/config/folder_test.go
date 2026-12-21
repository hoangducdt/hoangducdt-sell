package config

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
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
