package daemon

import (
	"io"
	"net/http"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/graphtest"
	"sell-onedrive/internal/ipc"
	"sell-onedrive/internal/store"
)

// Share (a link anyone with it can open / edit) and View online, as in OneDrive's own menu: the path is
// found in the store (shared folders through their link), the item asked of Graph by its own drive.
func TestShareAndWeb(t *testing.T) {
	srv := graphtest.New(t)
	var body string
	srv.Handle("POST /v1.0/drives/e/items/e!2/createLink", func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		body = string(b)
		_, _ = io.WriteString(w, `{"link":{"type":"edit","webUrl":"https://1drv.ms/w/abc"}}`)
	})
	srv.Handle("GET /v1.0/drives/d/items/f", func(w http.ResponseWriter, r *http.Request) {
		if !strings.Contains(r.URL.RawQuery, "webUrl") {
			t.Errorf("query %q", r.URL.RawQuery)
		}
		_, _ = io.WriteString(w, `{"id":"f","webUrl":"https://onedrive.live.com/?id=f"}`)
	})
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	_ = st.Update(ctx, func(tx *store.Tx) error {
		_ = tx.Put(&store.Item{DriveID: "d", ID: "root", Name: "root", Dir: true, Scope: "me", Inode: store.RootInode})
		_ = tx.Put(&store.Item{DriveID: "d", ID: "docs", ParentDrive: "d", ParentID: "root", Name: "Docs", Dir: true, Scope: "me"})
		_ = tx.Put(&store.Item{DriveID: "d", ID: "f", ParentDrive: "d", ParentID: "docs", Name: "a b.txt", Scope: "me"})
		_ = tx.Put(&store.Item{DriveID: "d", ID: store.LocalPrefix + "1", ParentDrive: "d", ParentID: "docs", Name: "new.txt", Scope: "me", Dirty: true})
		_ = tx.Put(&store.Item{DriveID: "d", ID: "link", ParentDrive: "d", ParentID: "root", Name: "Team", Dir: true, Scope: "me", RemoteDrive: "e", RemoteID: "e!1"})
		_ = tx.Put(&store.Item{DriveID: "e", ID: "e!1", Name: "Team (theirs)", Dir: true, Scope: "shared:e!1"})
		return tx.Put(&store.Item{DriveID: "e", ID: "e!2", ParentDrive: "e", ParentID: "e!1", Name: "plan.md", Scope: "shared:e!1"})
	})
	d := &Daemon{S: st, Mount: "/mnt/od", state: StateOK, transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1),
		G: graph.New(graph.Options{BaseURL: srv.GraphURL(), NetRetries: -1, MaxRetries: 1, BaseDelay: time.Millisecond})}

	res, err := d.handle(ctx, ipc.Request{Cmd: "shareEdit", Path: "/mnt/od/Team/plan.md"})
	if err != nil || res.(map[string]any)["url"] != "https://1drv.ms/w/abc" {
		t.Fatalf("%v %v", res, err)
	}
	if !strings.Contains(body, `"type":"edit"`) || !strings.Contains(body, `"scope":"anonymous"`) {
		t.Fatalf("body %s", body)
	}
	res, err = d.handle(ctx, ipc.Request{Cmd: "web", Path: "/mnt/od/Docs/a b.txt"})
	if err != nil || res.(map[string]any)["url"] != "https://onedrive.live.com/?id=f" {
		t.Fatalf("%v %v", res, err)
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "share", Path: "/mnt/od/Docs/new.txt"}); err == nil || !strings.Contains(err.Error(), "not uploaded") {
		t.Fatalf("a file not in the cloud yet: %v", err)
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "share", Path: "/mnt/od/Docs/none"}); err == nil {
		t.Fatal("a path that is not there")
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "web", Path: "/mnt/odd/x"}); err == nil {
		t.Fatal("outside the mount")
	}
}

// audit 6.160.8 R2-06: a page the server names was opened as given — a file:/// or another scheme from a server
// or proxy not to be trusted opened by the desktop. Only an https page goes to the shell.
func TestOnlyWebPagesAreOpened(t *testing.T) {
	for u, ok := range map[string]bool{
		"https://drive.google.com/file/d/x/view": true, "https://1drv.ms/w/abc": true,
		"file:///etc/passwd": false, "http://drive.google.com/x": false, "javascript:alert(1)": false,
		"https:///nohost": false, "": false,
	} {
		if _, err := webPage(u); (err == nil) != ok {
			t.Errorf("%q: %v", u, err)
		}
	}
}
