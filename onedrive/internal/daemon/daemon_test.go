package daemon

import (
	"context"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"sell-onedrive/internal/auth"
	"sell-onedrive/internal/ipc"
	"sell-onedrive/internal/store"
)

var ctx = context.Background()

func TestPathsAndCommands(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	var file, shared *store.Item
	_ = st.Update(ctx, func(tx *store.Tx) error {
		_ = tx.Put(&store.Item{DriveID: "d", ID: "root", Name: "root", Dir: true, Scope: "me", Inode: store.RootInode})
		_ = tx.Put(&store.Item{DriveID: "d", ID: "docs", ParentDrive: "d", ParentID: "root", Name: "Docs", Dir: true, Scope: "me"})
		file = &store.Item{DriveID: "d", ID: "f", ParentDrive: "d", ParentID: "docs", Name: "a b.txt", Scope: "me"}
		_ = tx.Put(file)
		_ = tx.Put(&store.Item{DriveID: "d", ID: "link", ParentDrive: "d", ParentID: "root", Name: "Team", Dir: true, Scope: "me", RemoteDrive: "e", RemoteID: "e!1"})
		_ = tx.Put(&store.Item{DriveID: "e", ID: "e!1", Name: "Team (theirs)", Dir: true, Scope: "shared:e!1"})
		shared = &store.Item{DriveID: "e", ID: "e!2", ParentDrive: "e", ParentID: "e!1", Name: "plan.md", Scope: "shared:e!1"}
		_ = tx.Put(shared)
		_ = tx.Enqueue("d", "f", store.KindUpload)
		_ = tx.Enqueue("d", "docs", store.KindDelete)
		q, _ := tx.Queue()
		q[0].Attempts, q[0].NextTry, q[0].LastError = 3, 1<<62, "HTTP 423 resourceLocked"
		return tx.UpdateTransfer(&q[0])
	})
	d := &Daemon{S: st, Mount: "/mnt/od", state: StateOK, transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1)}
	if p := d.pathOf(file); p != "/mnt/od/Docs/a b.txt" {
		t.Fatalf("path %q", p)
	}
	if p := d.pathOf(shared); p != "/mnt/od/Team/plan.md" {
		t.Fatalf("a shared file is shown under its link: %q", p)
	}
	res, err := d.handle(ctx, ipc.Request{Cmd: "status"})
	if err != nil {
		t.Fatal(err)
	}
	s := res.(map[string]any)
	failed := s["failed"].([]any)
	if s["state"] != StateOK || s["queue"].(map[string]int)["upload"] != 1 || len(failed) != 1 ||
		!strings.Contains(failed[0].(map[string]any)["error"].(string), "423") || failed[0].(map[string]any)["path"] != "/mnt/od/Docs/a b.txt" {
		t.Fatalf("%+v", s)
	}
	if res, _ := d.handle(ctx, ipc.Request{Cmd: "retry"}); res.(map[string]any)["retried"] != 1 {
		t.Fatalf("%+v", res)
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "confirmDeletes"}); err == nil {
		t.Fatal("confirmDeletes with no deletesUpTo: refused (only what the user was shown goes)")
	}
	if res, _ := d.handle(ctx, ipc.Request{Cmd: "confirmDeletes", Item: "999"}); res.(map[string]any)["confirmed"] != 2 { // the folder + its file
		t.Fatalf("%+v", res)
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "free", Path: "/mnt/odd/x"}); err == nil {
		t.Fatal("a path outside the mount (with a common prefix)")
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "pause"}); err != nil || !d.paused || d.state != StatePaused {
		t.Fatal("pause")
	}
}

// The sign-in runs inside the daemon (the shell shows the code; no terminal): the command answers with
// the page and the code, a second request while it runs gets the same code, the status carries it until
// it ends, then the result.
func TestLogin(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	finish := make(chan error)
	calls := 0
	d := &Daemon{S: st, Mount: "/mnt/od", state: StateNeedLogin, transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1)}
	d.Login = func(ctx context.Context, show func(*auth.DeviceCode)) error {
		calls++
		show(&auth.DeviceCode{VerificationURI: "https://example.invalid/devicelogin", UserCode: "ABCD-EFGH", ExpiresIn: 900})
		return <-finish
	}
	res, err := d.handle(ctx, ipc.Request{Cmd: "login"})
	if err != nil || res.(map[string]any)["code"] != "ABCD-EFGH" || res.(map[string]any)["url"] != "https://example.invalid/devicelogin" {
		t.Fatalf("%+v %v", res, err)
	}
	if res, _ := d.handle(ctx, ipc.Request{Cmd: "login"}); res.(map[string]any)["code"] != "ABCD-EFGH" || calls != 1 {
		t.Fatalf("a second request while signing in: %+v (calls %d)", res, calls)
	}
	s, _ := d.Status(ctx)
	if s["login"] == nil {
		t.Fatalf("status while signing in: %+v", s)
	}
	finish <- auth.ErrDeclined
	waitFor(t, func() bool { s, _ := d.Status(ctx); return s["login"] == nil && s["loginResult"] == "declined" })
	if _, err := d.handle(ctx, ipc.Request{Cmd: "login"}); err != nil || calls != 2 {
		t.Fatal("a new sign-in after one ended")
	}
	finish <- nil
	waitFor(t, func() bool { s, _ := d.Status(ctx); return s["loginResult"] == "ok" })
	select {
	case <-d.wake:
	default:
		t.Fatal("signed in: the loop runs at once")
	}
}

func waitFor(t *testing.T, ok func() bool) {
	t.Helper()
	for i := 0; i < 200; i++ {
		if ok() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("timed out")
}

// Sign out: the saved sign-in is forgotten, the account and its space no longer shown, "need-login" at once.
func TestLogout(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	out := 0
	d := &Daemon{S: st, Mount: "/mnt/od", state: StateOK, owner: "someone", quota: [2]int64{10, 5},
		transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1)}
	d.Logout = func() error { out++; return nil }
	if _, err := d.handle(ctx, ipc.Request{Cmd: "logout"}); err != nil || out != 1 {
		t.Fatalf("%v %d", err, out)
	}
	s, _ := d.Status(ctx)
	if s["state"] != StateNeedLogin || s["owner"] != "" || s["quota"].(map[string]any)["total"] != int64(0) {
		t.Fatalf("%+v", s)
	}
}
