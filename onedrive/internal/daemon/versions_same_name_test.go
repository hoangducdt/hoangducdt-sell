package daemon

import (
	"io"
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"

	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/graphtest"
	"sell-onedrive/internal/ipc"
	"sell-onedrive/internal/store"
)

func TestSameNameInTwoFoldersOpensItsOwnVersion(t *testing.T) {
	srv := graphtest.New(t)
	for _, id := range []string{"fa", "fb"} {
		srv.Handle("GET /v1.0/drives/d/items/"+id+"/versions/1.0/content", func(w http.ResponseWriter, r *http.Request) {
			_, _ = io.WriteString(w, "text of "+id)
		})
	}
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	if err := st.Update(ctx, func(tx *store.Tx) error {
		for _, it := range []*store.Item{
			{DriveID: "d", ID: "root", Name: "root", Dir: true, Scope: "me", Inode: store.RootInode},
			{DriveID: "d", ID: "A", ParentDrive: "d", ParentID: "root", Name: "A", Dir: true, Scope: "me"},
			{DriveID: "d", ID: "B", ParentDrive: "d", ParentID: "root", Name: "B", Dir: true, Scope: "me"},
			{DriveID: "d", ID: "fa", ParentDrive: "d", ParentID: "A", Name: "report.txt", Scope: "me"},
			{DriveID: "d", ID: "fb", ParentDrive: "d", ParentID: "B", Name: "report.txt", Scope: "me"}} {
			if err := tx.Put(it); err != nil {
				return err
			}
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	d := &Daemon{S: st, Mount: "/mnt/od", VersionsDir: t.TempDir(), state: StateOK,
		G: graph.New(graph.Options{BaseURL: srv.GraphURL(), NetRetries: -1, MaxRetries: 1, BaseDelay: time.Millisecond})}
	for _, c := range [][2]string{{"A", "text of fa"}, {"B", "text of fb"}} {
		res, err := d.handle(ctx, ipc.Request{Cmd: "openVersion", Path: "/mnt/od/" + c[0] + "/report.txt", Version: "1.0"})
		if err != nil {
			t.Fatal(err)
		}
		if b, _ := os.ReadFile(res.(map[string]any)["file"].(string)); string(b) != c[1] {
			t.Errorf("%s/report.txt v1.0: got %q, want %q", c[0], b, c[1])
		}
	}
}
