package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"

	"sell-onedrive/internal/gdrivetest"
)

type noKeyring struct{}

func (noKeyring) Get() (string, error) { return "", errors.New("none") }
func (noKeyring) Set(string) error     { return errors.New("none") }
func (noKeyring) Delete() error        { return errors.New("none") }

// Google Drive from the first start to files both ways: no client, signing in through the browser, the
// mount, all apart from the OneDrive account.
func TestGoogleDriveMount(t *testing.T) {
	if f, err := os.OpenFile("/dev/fuse", os.O_RDWR, 0); err != nil {
		t.Skip("no /dev/fuse")
	} else {
		f.Close()
	}
	home, srv := t.TempDir(), gdrivetest.New(t)
	srv.RequireLogin()
	srv.Add("root0", "hello.txt", "text/plain", "hi")
	srv.Add("root0", "twin.txt", "text/plain", "1")
	srv.Add("root0", "twin.txt", "text/plain", "2")
	doc := srv.Add("root0", "Plan", "application/vnd.google-apps.document", "")
	var stdout, stderr bytes.Buffer
	e := func(out, errw io.Writer) env {
		return env{stdout: out, stderr: errw, http: srv.Client(), instant: true, keyring: noKeyring{},
			google: googleEnv{authURL: "https://accounts.invalid/auth", tokenURL: srv.URL + "/token", api: srv.URL, upload: srv.URL + "/upload"},
			getenv: func(k string) string {
				return map[string]string{"HOME": home, "XDG_RUNTIME_DIR": filepath.Join(home, "run")}[k]
			}}
	}
	do := func(args ...string) int {
		stdout.Reset()
		stderr.Reset()
		return run(context.Background(), append([]string{"--account", "gdrive"}, args...), e(&stdout, &stderr))
	}
	state := filepath.Join(home, ".local/state/hoangducdt/gdrive")
	if code := do("mount"); code != exitPermanent {
		t.Fatalf("no client: %d %s", code, stderr.String())
	}
	if b, _ := os.ReadFile(filepath.Join(state, startErrorFile)); !strings.Contains(string(b), `"no-client"`) {
		t.Fatalf("%s", b)
	}
	if code := run(context.Background(), []string{"--account", "other", "status"}, e(&stdout, &stderr)); code != 2 {
		t.Fatal("an unknown account")
	}
	cfg := filepath.Join(home, ".config/hoangducdt")
	_ = os.MkdirAll(cfg, 0o700)
	if err := os.WriteFile(filepath.Join(cfg, "gdrive-client.json"), []byte(`{"installed":{"client_id":"id","client_secret":"s3cret"}}`), 0o600); err != nil {
		t.Fatal(err)
	}

	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan int, 1)
	var log bytes.Buffer
	go func() { done <- run(ctx, []string{"--account", "gdrive", "mount"}, e(io.Discard, &log)) }()
	stopped := false
	stop := func() int {
		if stopped {
			return 0
		}
		stopped = true
		cancel()
		return <-done
	}
	defer stop()
	until := func(what string, ok func() bool) {
		t.Helper()
		for end := time.Now().Add(20 * time.Second); !ok(); time.Sleep(20 * time.Millisecond) {
			if time.Now().After(end) {
				stop()
				t.Fatalf("never: %s\n%s", what, log.String())
			}
		}
	}
	until("need-login", func() bool {
		return do("ctl", "status") == 0 && strings.Contains(stdout.String(), `"state":"need-login"`)
	})
	if code := do("ctl", "login"); code != 0 {
		t.Fatal(stderr.String())
	}
	var p struct{ URL, Code string }
	if err := json.Unmarshal(stdout.Bytes(), &p); err != nil || p.Code != "" {
		t.Fatalf("%s %v", stdout.String(), err)
	}
	u, _ := url.Parse(p.URL)
	resp, err := http.Get(u.Query().Get("redirect_uri") + "/?" + url.Values{"state": {u.Query().Get("state")}, "code": {"c0de"}}.Encode())
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()

	mnt := filepath.Join(home, "GoogleDrive")
	read := func(name string) string { b, _ := os.ReadFile(filepath.Join(mnt, name)); return string(b) }
	until("the files", func() bool { return read("hello.txt") == "hi" })
	if read("twin.txt") == "" {
		t.Fatal("twin.txt")
	}
	page := filepath.Join(mnt, "Plan.gdoc.html")
	if fi, err := os.Stat(page); err != nil || fi.Mode().Perm() != 0o444 || !strings.Contains(read("Plan.gdoc.html"), doc) {
		t.Fatalf("%v %v", fi, err)
	}
	if f, err := os.OpenFile(page, os.O_WRONLY, 0); !errors.Is(err, syscall.EACCES) {
		f.Close()
		t.Fatalf("an online document opened for writing: %v", err)
	}
	// names OneDrive refuses; names that differ by case only; an editor's safe-save
	for _, n := range []string{"CON", `what? "this": a|b.txt`, "Case.txt", "case.txt"} {
		if err := os.WriteFile(filepath.Join(mnt, n), []byte(n), 0o644); err != nil {
			t.Fatal(err)
		}
		until(n, func() bool { f := srv.Named(n); return len(f) == 1 && string(f[0].Data) == n })
	}
	if err := os.WriteFile(filepath.Join(mnt, ".new"), []byte("saved"), 0o644); err != nil {
		t.Fatal(err)
	}
	old := srv.Named("hello.txt")[0].ID
	if err := os.Rename(filepath.Join(mnt, ".new"), filepath.Join(mnt, "hello.txt")); err != nil {
		t.Fatal(err)
	}
	until("the safe-save", func() bool { return string(srv.File(old).Data) == "saved" })
	if err := os.Rename(filepath.Join(mnt, "CON"), page); !errors.Is(err, syscall.EACCES) {
		t.Fatalf("a file moved over an online document: %v", err)
	}
	if err := os.Remove(page); err != nil {
		t.Fatal(err)
	}
	until("in the bin", func() bool { return srv.File(doc).Trashed })
	if code := stop(); code != 0 {
		t.Fatalf("%d %s", code, log.String())
	}
	if _, err := os.Stat(filepath.Join(state, "gdrive.db")); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(home, ".local/state/hoangducdt/onedrive")); err == nil {
		t.Fatal("the OneDrive account's files were touched")
	}
	if code := do("status"); code != 0 || !strings.Contains(stdout.String(), `"driveType":"google"`) {
		t.Fatalf("%d %s %s", code, stdout.String(), stderr.String())
	}
}
