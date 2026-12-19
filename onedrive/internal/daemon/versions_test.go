package daemon

import (
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/graphtest"
	"sell-onedrive/internal/ipc"
	"sell-onedrive/internal/store"
)

// Version history, as OneDrive's own: the versions newest first (the first is the file now), an old one
// opened as a copy (the file itself untouched), one restored (it becomes the newest; the sync brings it).
func TestVersions(t *testing.T) {
	srv := graphtest.New(t)
	srv.Handle("GET /v1.0/drives/d/items/f/versions", func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, `{"value":[
			{"id":"3.0","lastModifiedDateTime":"2026-12-19T08:00:00Z","size":30,"lastModifiedBy":{"user":{"displayName":"Đức"}}},
			{"id":"2.0","lastModifiedDateTime":"2026-12-18T07:30:00Z","size":20,"lastModifiedBy":{"user":{"displayName":"Đức"}}}]}`)
	})
	srv.Handle("GET /v1.0/drives/d/items/f/versions/2.0/content", func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, "old text")
	})
	restored := ""
	srv.Handle("POST /v1.0/drives/d/items/f/versions/2.0/restoreVersion", func(w http.ResponseWriter, r *http.Request) {
		restored = "2.0"
		w.WriteHeader(http.StatusNoContent)
	})
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	_ = st.Update(ctx, func(tx *store.Tx) error {
		_ = tx.Put(&store.Item{DriveID: "d", ID: "root", Name: "root", Dir: true, Scope: "me", Inode: store.RootInode})
		return tx.Put(&store.Item{DriveID: "d", ID: "f", ParentDrive: "d", ParentID: "root", Name: "plan.md", Scope: "me"})
	})
	dir := t.TempDir()
	d := &Daemon{S: st, Mount: "/mnt/od", VersionsDir: dir, state: StateOK, transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1),
		G: graph.New(graph.Options{BaseURL: srv.GraphURL(), NetRetries: -1, MaxRetries: 1, BaseDelay: time.Millisecond})}

	res, err := d.handle(ctx, ipc.Request{Cmd: "versions", Path: "/mnt/od/plan.md"})
	if err != nil {
		t.Fatal(err)
	}
	vs := res.(map[string]any)["versions"].([]map[string]any)
	if len(vs) != 2 || vs[0]["id"] != "3.0" || vs[1]["size"] != int64(20) || vs[1]["by"] != "Đức" || vs[1]["at"] != "2026-12-18T07:30:00Z" {
		t.Fatalf("%v", vs)
	}
	res, err = d.handle(ctx, ipc.Request{Cmd: "openVersion", Path: "/mnt/od/plan.md", Version: "2.0"})
	if err != nil {
		t.Fatal(err)
	}
	file := res.(map[string]any)["file"].(string)
	if b, _ := os.ReadFile(file); string(b) != "old text" || !strings.HasPrefix(file, dir) ||
		!strings.HasPrefix(filepath.Base(file), "plan (") || filepath.Ext(file) != ".md" {
		t.Fatalf("%s %q", file, b)
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "openVersion", Path: "/mnt/od/plan.md", Version: "../x"}); err == nil {
		t.Fatal("a version id with a path in it")
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "restoreVersion", Path: "/mnt/od/plan.md", Version: "2.0"}); err != nil || restored != "2.0" {
		t.Fatalf("%v %q", err, restored)
	}
	select {
	case <-d.wake:
	default:
		t.Fatal("no sync after the restore")
	}
}

// audit 6.159.10 F-R2-11: "." and ".." were version ids — /versions/../content is the file's content URL.
func TestVersionIDNeverAPathStep(t *testing.T) {
	for _, bad := range []string{".", "..", "", "a/b", "../x", ".hidden"} {
		if versionID.MatchString(bad) {
			t.Errorf("%q taken for a version id", bad)
		}
	}
	for _, good := range []string{"1.0", "current", "17", "a_b-c.2"} {
		if !versionID.MatchString(good) {
			t.Errorf("%q refused", good)
		}
	}
}

// audit 6.159.10 F-R2-10: two versions opened in the same second took the same name — the second wrote over
// the first (maybe open in an app); copies older than a day went only when another was opened.
func TestOpenVersionTwiceSameSecond(t *testing.T) {
	srv := graphtest.New(t)
	for _, v := range []string{"1.0", "2.0"} {
		srv.Handle("GET /v1.0/drives/d/items/f/versions/"+v+"/content", func(w http.ResponseWriter, r *http.Request) {
			_, _ = io.WriteString(w, "text "+v)
		})
	}
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	_ = st.Update(ctx, func(tx *store.Tx) error {
		_ = tx.Put(&store.Item{DriveID: "d", ID: "root", Name: "root", Dir: true, Scope: "me", Inode: store.RootInode})
		return tx.Put(&store.Item{DriveID: "d", ID: "f", ParentDrive: "d", ParentID: "root", Name: "plan.md", Scope: "me"})
	})
	d := &Daemon{S: st, Mount: "/mnt/od", VersionsDir: t.TempDir(), state: StateOK,
		G: graph.New(graph.Options{BaseURL: srv.GraphURL(), NetRetries: -1, MaxRetries: 1, BaseDelay: time.Millisecond})}
	files := map[string]string{}
	for _, v := range []string{"1.0", "2.0", "1.0"} {
		res, err := d.handle(ctx, ipc.Request{Cmd: "openVersion", Path: "/mnt/od/plan.md", Version: v})
		if err != nil {
			t.Fatal(err)
		}
		files[res.(map[string]any)["file"].(string)] = "text " + v
	}
	if len(files) != 2 { // (the same version twice: the same copy, opened again)
		t.Fatalf("%v", files)
	}
	for f, want := range files {
		if b, _ := os.ReadFile(f); string(b) != want {
			t.Fatalf("%s: %q, want %q", f, b, want)
		}
	}
}

func TestOldVersionCopiesRemoved(t *testing.T) {
	dir := t.TempDir()
	old, fresh := filepath.Join(dir, "plan (old).md"), filepath.Join(dir, "plan (new).md")
	for _, f := range []string{old, fresh} {
		if err := os.WriteFile(f, []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	past := time.Now().Add(-25 * time.Hour)
	_ = os.Chtimes(old, past, past)
	d := &Daemon{VersionsDir: dir}
	d.tidyVersions() // (at start and each round: not only when another is opened)
	if _, err := os.Stat(old); err == nil {
		t.Fatal("a day-old copy kept")
	}
	if _, err := os.Stat(fresh); err != nil {
		t.Fatal("a fresh copy removed")
	}
}
