package daemon

import (
	"os"
	"path/filepath"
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
	d := &Daemon{Mount: mount, Home: home, StateDir: state, Host: "laptop", state: StateOK,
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
