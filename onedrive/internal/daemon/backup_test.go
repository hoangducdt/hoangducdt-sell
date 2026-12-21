package daemon

import (
	"os"
	"path/filepath"
	"sell-onedrive/internal/names"
	"sell-onedrive/internal/remote"
	"strings"
	"sync"
	"testing"
	"time"

	"sell-onedrive/internal/ipc"
)

// Folder backup, as OneDrive's own: Documents moves into OneDrive/Documents and the XDG folder points
// there (user-dirs.dirs backed up first); stopped, it points back to the old folder (made again), the
// files staying in OneDrive.
func TestFolderBackup(t *testing.T) {
	home, mount, state := t.TempDir(), t.TempDir(), t.TempDir()
	cfg := filepath.Join(home, ".config", "user-dirs.dirs")
	_ = os.MkdirAll(filepath.Dir(cfg), 0o755)
	_ = os.WriteFile(cfg, []byte("XDG_DOCUMENTS_DIR=\"$HOME/Tài liệu\"\n"), 0o644)
	docs := filepath.Join(home, "Tài liệu")
	_ = os.MkdirAll(filepath.Join(docs, "work"), 0o755)
	_ = os.WriteFile(filepath.Join(docs, "work", "plan.md"), []byte("plan"), 0o644)
	var mu sync.Mutex
	var set [][2]string
	got := func() [][2]string { mu.Lock(); defer mu.Unlock(); return append([][2]string(nil), set...) }
	d := &Daemon{Mount: mount, Home: home, StateDir: state, Host: "laptop", state: StateOK, G: namesOnly{},
		transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1),
		SetUserDir: func(key, path string) error {
			mu.Lock()
			set = append(set, [2]string{key, path})
			mu.Unlock()
			return os.WriteFile(cfg, []byte("XDG_"+key+"_DIR=\""+path+"\"\n"), 0o644)
		}}

	res, err := d.handle(ctx, ipc.Request{Cmd: "backup"})
	if err != nil {
		t.Fatal(err)
	}
	fs := res.(map[string]any)["folders"].([]map[string]any)
	if len(fs) != 3 || fs[1]["key"] != "DOCUMENTS" || fs[1]["local"] != docs || fs[1]["on"] != false || fs[0]["local"] != "" {
		t.Fatalf("%v", fs)
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "backupStart", Item: "DOCUMENTS"}); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if res, _ := d.handle(ctx, ipc.Request{Cmd: "backup"}); res.(map[string]any)["folders"].([]map[string]any)[1]["moving"] == nil {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	target := filepath.Join(mount, "Documents")
	if b, _ := os.ReadFile(filepath.Join(target, "work", "plan.md")); string(b) != "plan" {
		t.Fatal("not moved")
	}
	if set := got(); len(set) != 1 || set[0] != [2]string{"DOCUMENTS", target} {
		t.Fatalf("%v", set)
	}
	if b, _ := os.ReadFile(filepath.Join(state, "user-dirs.dirs.bak")); string(b) != "XDG_DOCUMENTS_DIR=\"$HOME/Tài liệu\"\n" {
		t.Fatalf("no copy of the user's file first: %q", b)
	}
	res, _ = d.handle(ctx, ipc.Request{Cmd: "backup"})
	if f := res.(map[string]any)["folders"].([]map[string]any)[1]; f["on"] != true || f["local"] != docs {
		t.Fatalf("%v", f)
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "backupStop", Item: "DOCUMENTS"}); err != nil {
		t.Fatal(err)
	}
	if set := got(); len(set) != 2 || set[1] != [2]string{"DOCUMENTS", docs} {
		t.Fatalf("%v", set)
	}
	if _, err := os.Stat(filepath.Join(target, "work", "plan.md")); err != nil {
		t.Fatal("stopping keeps the files in OneDrive")
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "backupStart", Item: "MUSIC"}); err == nil {
		t.Fatal("not a folder backed up")
	}
}

func backupDaemon(t *testing.T, home, mount, dirs string) (*Daemon, *[][2]string) {
	t.Helper()
	cfg := filepath.Join(home, ".config", "user-dirs.dirs")
	_ = os.MkdirAll(filepath.Dir(cfg), 0o755)
	_ = os.WriteFile(cfg, []byte(dirs), 0o644)
	set := &[][2]string{}
	return &Daemon{Mount: mount, Home: home, StateDir: t.TempDir(), Host: "h", state: StateOK, G: namesOnly{},
		transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1),
		SetUserDir: func(key, path string) error {
			*set = append(*set, [2]string{key, path})
			return os.WriteFile(cfg, []byte("XDG_"+key+"_DIR=\""+path+"\"\n"), 0o644)
		}}, set
}

// audit 6.159.10 F-05 / F-R2-05 (CRITICAL): a folder holding the drive, inside it, holding the home
// folder, or a disk of its own is never backed up — Documents holding ~/Documents/OneDrive moved the
// whole drive into itself (a cloud move of every item)
func TestBackupRefusesFoldersItMustNotMove(t *testing.T) {
	root := t.TempDir()
	home := filepath.Join(root, "home", "u")
	cases := map[string]struct{ mount, dir, want string }{
		"holds the drive":  {filepath.Join(home, "Documents", "OneDrive"), "$HOME/Documents", "holds-drive"},
		"inside the drive": {filepath.Join(home, "OneDrive"), "$HOME/OneDrive/Tài liệu", "inside-drive"},
		"holds home":       {filepath.Join(home, "OneDrive"), filepath.Join(root, "home"), "holds-home"},
	}
	for name, c := range cases {
		_ = os.MkdirAll(c.mount, 0o755)
		dir := strings.Replace(c.dir, "$HOME", home, 1)
		_ = os.MkdirAll(dir, 0o755)
		_ = os.WriteFile(filepath.Join(c.mount, "cloud.txt"), []byte("c"), 0o644)
		d, set := backupDaemon(t, home, c.mount, "XDG_DOCUMENTS_DIR=\""+c.dir+"\"\n")
		res, _ := d.handle(ctx, ipc.Request{Cmd: "backup"})
		if p := res.(map[string]any)["folders"].([]map[string]any)[1]["problem"]; p != c.want {
			t.Errorf("%s: problem %v", name, p)
		}
		if _, err := d.handle(ctx, ipc.Request{Cmd: "backupStart", Item: "DOCUMENTS"}); err == nil {
			t.Errorf("%s: started", name)
		}
		time.Sleep(20 * time.Millisecond)
		if b, err := os.ReadFile(filepath.Join(c.mount, "cloud.txt")); err != nil || string(b) != "c" || len(*set) != 0 {
			t.Errorf("%s: drive touched %v %v", name, err, *set)
		}
		_ = os.RemoveAll(filepath.Join(root, "home"))
	}
}

// audit 6.159.10 R3-3 / F-R2-06: at login xdg-user-dirs points a folder whose target is missing (the
// drive not mounted yet) back at $HOME; the daemon, once mounted, points it at OneDrive again
func TestBackupReassertedAfterXdgReset(t *testing.T) {
	home, mount := t.TempDir(), t.TempDir()
	d, set := backupDaemon(t, home, mount, "XDG_DOCUMENTS_DIR=\"$HOME/\"\n")
	_ = os.WriteFile(d.backupFile(), []byte(`{"DOCUMENTS":"`+filepath.Join(home, "Documents")+`"}`), 0o600)
	d.BackupReconcile()
	target := filepath.Join(mount, "Documents")
	if len(*set) != 1 || (*set)[0] != [2]string{"DOCUMENTS", target} {
		t.Fatalf("%v", *set)
	}
	if fi, err := os.Stat(target); err != nil || !fi.IsDir() {
		t.Fatal("target not made")
	}
	res, _ := d.handle(ctx, ipc.Request{Cmd: "backup"})
	if f := res.(map[string]any)["folders"].([]map[string]any)[1]; f["on"] != true || f["local"] != filepath.Join(home, "Documents") {
		t.Fatalf("%v", f)
	}
	d.BackupReconcile() // already there: nothing more
	if len(*set) != 1 {
		t.Fatalf("%v", *set)
	}
}

// uninstall / OneDrive turned off (audit 6.159.10 R3-3): every folder backed up points back at its old one
func TestUnbackupAll(t *testing.T) {
	home, mount := t.TempDir(), t.TempDir()
	d, set := backupDaemon(t, home, mount, "XDG_PICTURES_DIR=\""+filepath.Join(mount, "Pictures")+"\"\n")
	old := filepath.Join(home, "Ảnh")
	_ = os.WriteFile(d.backupFile(), []byte(`{"PICTURES":"`+old+`"}`), 0o600)
	if err := d.UnbackupAll(); err != nil {
		t.Fatal(err)
	}
	if len(*set) != 1 || (*set)[0] != [2]string{"PICTURES", old} {
		t.Fatalf("%v", *set)
	}
	if fi, err := os.Stat(old); err != nil || !fi.IsDir() || len(d.backupOld()) != 0 {
		t.Fatal("not back")
	}
}

// audit 6.159.10 F-17: without xdg-user-dirs-update the backup moved every file, then could not point the
// folder at OneDrive — and every retry failed the same way. It is refused before anything moves.
func TestBackupRefusedWithoutUserDirsTool(t *testing.T) {
	home := t.TempDir()
	mount := filepath.Join(home, "OneDrive")
	_ = os.MkdirAll(filepath.Join(home, "Documents"), 0o755)
	_ = os.WriteFile(filepath.Join(home, "Documents", "a.txt"), []byte("a"), 0o644)
	_ = os.MkdirAll(mount, 0o755)
	d, set := backupDaemon(t, home, mount, "XDG_DOCUMENTS_DIR=\"$HOME/Documents\"\n")
	d.HasUserDirsTool = func() bool { return false }
	res, _ := d.handle(ctx, ipc.Request{Cmd: "backup"})
	if p := res.(map[string]any)["folders"].([]map[string]any)[1]["problem"]; p != "no-tool" {
		t.Fatalf("problem %v", p)
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "backupStart", Item: "DOCUMENTS"}); err == nil {
		t.Fatal("started")
	}
	time.Sleep(20 * time.Millisecond)
	if _, err := os.Stat(filepath.Join(home, "Documents", "a.txt")); err != nil || len(*set) != 0 {
		t.Fatalf("moved: %v %v", err, *set)
	}
}

// namesOnly: a drive that only says its name rules (what a backup asks of it).
type namesOnly struct{ remote.Drive }

func (namesOnly) Names() remote.Names { return names.OneDrive{} }

// audit 6.160.8 R3b-H2: both drives' daemons reconciled at login — one whose backup.json still had a folder
// pointed it back at its own drive though it was the other drive's now (flip-flop, files sent to the wrong
// cloud). Pointed again only when xdg reset it ($HOME, nothing, its old folder); a folder elsewhere is left.
func TestTwoAccountsCannotClaimSameXDGFolder(t *testing.T) {
	home, mount := t.TempDir(), t.TempDir()
	other := filepath.Join(t.TempDir(), "GoogleDrive", "Documents")
	d, set := backupDaemon(t, home, mount, "XDG_DOCUMENTS_DIR=\""+other+"\"\n")
	_ = os.WriteFile(d.backupFile(), []byte(`{"DOCUMENTS":"`+filepath.Join(home, "Documents")+`"}`), 0o600)
	d.BackupReconcile()
	if len(*set) != 0 {
		t.Fatalf("claimed the other drive's folder: %v", *set)
	}
}
