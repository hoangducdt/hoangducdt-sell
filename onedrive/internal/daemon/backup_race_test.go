package daemon

import (
	"os"
	"path/filepath"
	"sync"
	"testing"

	"sell-onedrive/internal/ipc"
)

// audit 6.159.10 F-22: backup.json was read, changed and written with nothing held — two folders done at
// once and one of them was forgotten (never pointed back when stopped).
func TestBackupJSONConcurrentWrites(t *testing.T) {
	home, state := t.TempDir(), t.TempDir()
	d := &Daemon{Mount: t.TempDir(), Home: home, StateDir: state, state: StateOK,
		transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1),
		SetUserDir: func(string, string) error { return nil }}
	for round := 0; round < 30; round++ {
		if err := d.saveBackupOld(map[string]string{"DESKTOP": filepath.Join(home, "a"), "PICTURES": filepath.Join(home, "b")}); err != nil {
			t.Fatal(err)
		}
		var wg sync.WaitGroup
		for _, k := range []string{"DESKTOP", "PICTURES"} {
			wg.Add(1)
			go func() { defer wg.Done(); _, _ = d.backupStop(k) }()
		}
		wg.Wait()
		if left := d.backupOld(); len(left) != 0 {
			t.Fatalf("round %d: %v left", round, left)
		}
	}
}

// audit 6.159.10 F-23: stopping a backup while its files were still moving pointed the folder back and
// forgot it — then the move ended and pointed it into OneDrive again, with nothing to point it back.
func TestBackupStopWhileMoving(t *testing.T) {
	home, mount, state := t.TempDir(), t.TempDir(), t.TempDir()
	docs := filepath.Join(home, "Documents")
	_ = os.MkdirAll(docs, 0o755)
	d := &Daemon{Mount: mount, Home: home, StateDir: state, state: StateOK,
		transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1),
		SetUserDir: func(string, string) error { return nil }}
	d.backupRun = map[string]map[string]any{"DOCUMENTS": {"done": 1, "total": 9}}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "backupStop", Item: "DOCUMENTS"}); err == nil {
		t.Fatal("stopped while moving")
	}
}
