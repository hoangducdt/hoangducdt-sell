package daemon

import (
	"io"
	"net/http"
	"path/filepath"
	"testing"
	"time"

	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/graphtest"
	"sell-onedrive/internal/ipc"
	"sell-onedrive/internal/store"
)

// Recently deleted, as OneDrive's own recycle bin: what went (here or elsewhere) newest first, each
// brought back by its id; one gone from the bin meanwhile is dropped from the list with a plain error.
func TestDeletedAndUndelete(t *testing.T) {
	srv := graphtest.New(t)
	var body string
	srv.Handle("POST /v1.0/drives/d/items/f/restore", func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		body = string(b)
		_, _ = io.WriteString(w, `{"id":"f","name":"a.txt"}`)
	})
	srv.Handle("POST /v1.0/drives/d/items/old/restore", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		_, _ = io.WriteString(w, `{"error":{"code":"itemNotFound","message":"gone"}}`)
	})
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	t0 := time.Date(2026, 12, 19, 8, 0, 0, 0, time.UTC)
	_ = st.Update(ctx, func(tx *store.Tx) error {
		_ = tx.Put(&store.Item{DriveID: "d", ID: "root", Name: "root", Dir: true, Scope: "me", Inode: store.RootInode})
		_ = tx.Put(&store.Item{DriveID: "d", ID: "docs", ParentDrive: "d", ParentID: "root", Name: "Docs", Dir: true, Scope: "me"})
		f := &store.Item{DriveID: "d", ID: "f", ParentDrive: "d", ParentID: "docs", Name: "a.txt", Size: 5, Scope: "me"}
		_ = tx.AddBin(f, tx.Path(f), t0)
		return tx.AddBin(&store.Item{DriveID: "d", ID: "old", ParentDrive: "d", ParentID: "root", Name: "Old", Dir: true, Scope: "me"}, "Old", t0.Add(-time.Hour))
	})
	d := &Daemon{S: st, Mount: "/mnt/od", state: StateOK, transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1),
		G: graph.New(graph.Options{BaseURL: srv.GraphURL(), NetRetries: -1, MaxRetries: 1, BaseDelay: time.Millisecond})}

	res, err := d.handle(ctx, ipc.Request{Cmd: "deleted"})
	if err != nil {
		t.Fatal(err)
	}
	items := res.(map[string]any)["items"].([]map[string]any)
	if len(items) != 2 || items[0]["path"] != "/mnt/od/Docs/a.txt" || items[0]["item"] != "d/f" || items[1]["dir"] != true ||
		items[0]["at"] != "2026-12-19T08:00:00Z" || items[0]["size"] != int64(5) {
		t.Fatalf("%v", items)
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "undelete", Item: "d/f"}); err != nil || body != "{}" {
		t.Fatalf("%v %q", err, body)
	}
	select {
	case <-d.wake:
	default:
		t.Fatal("no sync after bringing it back")
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "undelete", Item: "d/old"}); err == nil {
		t.Fatal("gone from the bin: an error")
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "undelete", Item: "d/nope"}); err == nil {
		t.Fatal("not listed: refused")
	}
	res, _ = d.handle(ctx, ipc.Request{Cmd: "deleted"})
	if n := len(res.(map[string]any)["items"].([]map[string]any)); n != 0 {
		t.Fatalf("%d left: brought back and gone ones leave the list", n)
	}
}
