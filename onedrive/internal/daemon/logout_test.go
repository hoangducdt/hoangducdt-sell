package daemon

import (
	"context"
	"path/filepath"
	"testing"

	"sell-onedrive/internal/ipc"
	"sell-onedrive/internal/store"
)

// audit 6.159.10 F-R2-14: after signing out, an upload session already open went on sending (its URL needs
// no token), and the round went on. Signing out stops the round and forgets the open sessions; signed out,
// no round starts.
func TestLogoutStopsUploads(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	_ = st.Update(ctx, func(tx *store.Tx) error {
		_ = tx.Put(&store.Item{DriveID: "d", ID: "f", Name: "big.iso", Scope: "me"})
		_ = tx.Enqueue("d", "f", store.KindUpload)
		q, _ := tx.Queue()
		q[0].UploadURL, q[0].Offset = "https://upload.example/session", 1<<20
		return tx.UpdateTransfer(&q[0])
	})
	d := &Daemon{S: st, Mount: "/mnt/od", state: StateSyncing, transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1)}
	d.Logout = func() error { return nil }
	round, cancel := context.WithCancel(ctx)
	d.roundCancel = cancel
	if _, err := d.handle(ctx, ipc.Request{Cmd: "logout"}); err != nil {
		t.Fatal(err)
	}
	if round.Err() == nil {
		t.Fatal("the round goes on")
	}
	var q []store.Transfer
	_ = st.View(ctx, func(tx *store.Tx) (err error) { q, err = tx.Queue(); return })
	if len(q) != 1 || q[0].UploadURL != "" || q[0].Offset != 0 {
		t.Fatalf("%+v: the open session kept", q)
	}
	// signed out: a round does not start (no runner here — it would be used)
	d.NeedLogin = func() bool { return true }
	d.once(ctx)
	if s, _ := d.Status(ctx); s["state"] != StateNeedLogin {
		t.Fatalf("%v", s["state"])
	}
}
