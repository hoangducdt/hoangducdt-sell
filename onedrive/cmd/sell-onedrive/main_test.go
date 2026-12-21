package main

import (
	"bytes"
	"context"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"

	"sell-onedrive/internal/config"
	"sell-onedrive/internal/daemon"
	"sell-onedrive/internal/graphtest"
	"sell-onedrive/internal/place"
	"sell-onedrive/internal/quickxor"
)

type harness struct {
	home           string
	srv            *graphtest.Server
	stdout, stderr bytes.Buffer
}

func newHarness(t *testing.T) *harness {
	h := &harness{home: t.TempDir(), srv: graphtest.New(t)}
	return h
}

func (h *harness) run(args ...string) int {
	h.stdout.Reset()
	h.stderr.Reset()
	return run(context.Background(), args, env{
		getenv: func(k string) string {
			switch k {
			case "HOME":
				return h.home
			case "XDG_RUNTIME_DIR":
				return filepath.Join(h.home, "run")
			}
			return ""
		},
		stdout: &h.stdout, stderr: &h.stderr,
		authority: h.srv.AuthorityURL(), graphURL: h.srv.GraphURL(), http: h.srv.Client(), instant: true,
	})
}

func (h *harness) writeConfig(t *testing.T, s string) {
	p := filepath.Join(h.home, ".config", "hoangducdt", "onedrive.json")
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(s), 0o600); err != nil {
		t.Fatal(err)
	}
}

func TestLoginStatusLogout(t *testing.T) {
	h := newHarness(t)
	// no onedrive.json: the built-in client ID, nothing to set up before signing in
	if code := h.run("status"); code != 3 || !strings.Contains(h.stdout.String(), `"need-login"`) {
		t.Fatalf("no config: %d %s", code, h.stdout.String())
	}
	h.writeConfig(t, `{`)
	if code := h.run("status"); code != 1 || !strings.Contains(h.stdout.String(), `"no-config"`) {
		t.Fatalf("broken config: %d %s", code, h.stdout.String())
	}
	h.writeConfig(t, `{"clientId":"`+h.srv.ClientID+`"}`)
	if code := h.run("status"); code != 3 || !strings.Contains(h.stdout.String(), `"need-login"`) {
		t.Fatalf("before login: %d %s", code, h.stdout.String())
	}
	if code := h.run("login"); code != 0 || !strings.Contains(h.stderr.String(), h.srv.UserCode) {
		t.Fatalf("login: %d %s", code, h.stderr.String())
	}
	tok := filepath.Join(h.home, ".local", "state", "hoangducdt", "onedrive", "token.json")
	if fi, err := os.Stat(tok); err != nil || fi.Mode().Perm() != 0o600 {
		t.Fatalf("token file: %v %v", fi, err)
	}
	if code := h.run("status"); code != 0 || !strings.Contains(h.stdout.String(), `"driveType":"personal"`) ||
		!strings.Contains(h.stdout.String(), `"total":1099511627776`) {
		t.Fatalf("status: %d %s %s", code, h.stdout.String(), h.stderr.String())
	}
	h.srv.NewDrive("0A1B2C3D4E5F6071").AddFile("0A1B2C3D4E5F6071!101", "a.txt", "abc")
	if code := h.run("sync"); code != 0 || !strings.Contains(h.stdout.String(), `"files":1`) || !strings.Contains(h.stdout.String(), `"bytes":3`) {
		t.Fatalf("sync: %d %s %s", code, h.stdout.String(), h.stderr.String())
	}
	if fi, err := os.Stat(filepath.Join(h.home, ".local", "state", "hoangducdt", "onedrive", "onedrive.db")); err != nil || fi.Mode().Perm() != 0o600 {
		t.Fatalf("database: %v %v", fi, err)
	}
	if code := h.run("logout"); code != 0 {
		t.Fatal("logout")
	}
	if _, err := os.Stat(tok); !os.IsNotExist(err) {
		t.Fatal("logout left the token")
	}
	h.srv.Close()
	h.srv2offline(t)
}

// with a login but no network: "offline", not an error and not "need-login"
func (h *harness) srv2offline(t *testing.T) {
	tok := filepath.Join(h.home, ".local", "state", "hoangducdt", "onedrive", "token.json")
	_ = os.MkdirAll(filepath.Dir(tok), 0o700)
	_ = os.WriteFile(tok, []byte(`{"access_token":"a","refresh_token":"r","expiry":"2000-01-01T00:00:00Z"}`), 0o600)
	if code := h.run("status"); code != 4 || !strings.Contains(h.stdout.String(), `"offline"`) {
		t.Fatalf("offline: %d %s %s", code, h.stdout.String(), h.stderr.String())
	}
}

func TestQuickxorAndUsage(t *testing.T) {
	h := newHarness(t)
	p := filepath.Join(h.home, "f.bin")
	data := bytes.Repeat([]byte("sell"), 1000)
	_ = os.WriteFile(p, data, 0o600)
	if code := h.run("quickxor", p); code != 0 || strings.TrimSpace(h.stdout.String()) != quickxor.Sum(data) {
		t.Fatalf("quickxor: %d %q", code, h.stdout.String())
	}
	if code := h.run("quickxor", filepath.Join(h.home, "none")); code != 1 {
		t.Fatal("missing file")
	}
	for _, args := range [][]string{nil, {"bogus"}, {"quickxor"}} {
		if code := h.run(args...); code != 2 || !strings.Contains(h.stderr.String(), "usage") {
			t.Fatalf("%v: %d", args, code)
		}
	}
	if code := h.run("--help"); code != 0 {
		t.Fatal("help")
	}
}

func TestMount(t *testing.T) {
	if _, err := exec.LookPath("fusermount3"); err != nil {
		t.Skip("no fusermount3")
	}
	if f, err := os.OpenFile("/dev/fuse", os.O_RDWR, 0); err != nil {
		t.Skip("no /dev/fuse")
	} else {
		f.Close()
	}
	h := newHarness(t)
	h.writeConfig(t, `{"clientId":"`+h.srv.ClientID+`"}`)
	if code := h.run("login"); code != 0 {
		t.Fatal("login")
	}
	d := h.srv.NewDrive("0A1B2C3D4E5F6071")
	d.AddFile(d.RootID, "hello.txt", "hi")
	mnt := t.TempDir()
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan int, 1)
	var stderr bytes.Buffer
	go func() {
		done <- run(ctx, []string{"mount", mnt}, env{
			getenv: func(k string) string {
				switch k {
				case "HOME":
					return h.home
				case "XDG_RUNTIME_DIR":
					return filepath.Join(h.home, "run")
				}
				return ""
			},
			stdout: io.Discard, stderr: &stderr,
			authority: h.srv.AuthorityURL(), graphURL: h.srv.GraphURL(), http: h.srv.Client(), instant: true,
		})
	}()
	var got []byte
	for i := 0; i < 200; i++ {
		if b, err := os.ReadFile(filepath.Join(mnt, "hello.txt")); err == nil {
			got = b
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if string(got) != "hi" {
		cancel()
		<-done
		t.Fatalf("read through the mount: %q (%s)", got, stderr.String())
	}
	// the control socket
	if code := h.run("ctl", "status"); code != 0 || !strings.Contains(h.stdout.String(), `"mount":"`+mnt+`"`) {
		t.Fatalf("ctl status: %d %s %s", code, h.stdout.String(), h.stderr.String())
	}
	if code := h.run("ctl", "pin", filepath.Join(mnt, "hello.txt")); code != 0 {
		t.Fatalf("ctl pin: %s", h.stderr.String())
	}
	if code := h.run("ctl", "pin", "/etc/passwd"); code != 1 || !strings.Contains(h.stderr.String(), "is not under") {
		t.Fatalf("ctl pin outside the mount: %d %s", code, h.stderr.String())
	}
	h.run("ctl", "pause")
	for i := 0; ; i++ {
		h.run("ctl", "status")
		if strings.Contains(h.stdout.String(), `"state":"paused"`) {
			break
		}
		if i > 200 {
			t.Fatalf("never paused: %s", h.stdout.String())
		}
		time.Sleep(10 * time.Millisecond)
	}
	if code := h.run("ctl", "resume"); code != 0 || !strings.Contains(h.stdout.String(), `"paused":false`) {
		t.Fatal(h.stdout.String())
	}
	if code := h.run("ctl", "bogus"); code != 1 || !strings.Contains(h.stderr.String(), "unknown command") {
		t.Fatal(h.stderr.String())
	}
	d.AddFile(d.RootID, "later.txt", "x") // appears after a later sync
	for i := 0; ; i++ {
		if _, err := os.Stat(filepath.Join(mnt, "later.txt")); err == nil {
			break
		}
		if i > 200 {
			cancel()
			<-done
			t.Fatal("a new cloud file never appeared")
		}
		time.Sleep(20 * time.Millisecond)
	}
	// a file written here reaches the cloud
	if err := os.WriteFile(filepath.Join(mnt, "from-here.txt"), []byte("up"), 0o644); err != nil {
		cancel()
		<-done
		t.Fatal(err)
	}
	for i := 0; ; i++ {
		if id, ok := d.Lookup("from-here.txt"); ok {
			if c, _ := d.Content(id); c == "up" {
				break
			}
		}
		if i > 300 {
			cancel()
			<-done
			t.Fatalf("never uploaded: %s", stderr.String())
		}
		time.Sleep(20 * time.Millisecond)
	}
	// a second daemon on the same state is refused
	if code := h.run("sync"); code != 1 || !strings.Contains(h.stderr.String(), "another sell-onedrive") {
		t.Fatalf("second daemon: %d %s", code, h.stderr.String())
	}
	cancel()
	if code := <-done; code != 0 {
		t.Fatalf("mount exited %d: %s", code, stderr.String())
	}
	if _, err := os.Stat(filepath.Join(mnt, "hello.txt")); err == nil {
		t.Fatal("still mounted after stop")
	}
}

func TestStatusShowsQueueAndConfirm(t *testing.T) {
	h := newHarness(t)
	h.writeConfig(t, `{"clientId":"`+h.srv.ClientID+`"}`)
	if code := h.run("confirm-deletes"); code != 1 {
		t.Fatal("nothing synced yet")
	}
	h.run("login")
	h.srv.NewDrive("0A1B2C3D4E5F6071")
	h.run("sync")
	if code := h.run("status"); code != 0 || !strings.Contains(h.stdout.String(), `"queued":0`) || !strings.Contains(h.stdout.String(), `"deletesHeld":0`) {
		t.Fatalf("%d %s", code, h.stdout.String())
	}
	if code := h.run("confirm-deletes"); code != 0 || !strings.Contains(h.stdout.String(), `"confirmed":0`) {
		t.Fatalf("%d %s %s", code, h.stdout.String(), h.stderr.String())
	}
}

// A first start: the mount runs before any sign-in (empty, "need-login"), and the sign-in is done through
// the control socket — the shell shows the code, no terminal. Then the drive fills in.
func TestMountThenSignInThroughSocket(t *testing.T) {
	if f, err := os.OpenFile("/dev/fuse", os.O_RDWR, 0); err != nil {
		t.Skip("no /dev/fuse")
	} else {
		f.Close()
	}
	h := newHarness(t)
	h.writeConfig(t, `{"clientId":"`+h.srv.ClientID+`"}`)
	d := h.srv.NewDrive("0A1B2C3D4E5F6071")
	d.AddFile(d.RootID, "hello.txt", "hi")
	mnt := t.TempDir()
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan int, 1)
	var stderr bytes.Buffer
	go func() {
		done <- run(ctx, []string{"mount", mnt}, env{
			getenv: func(k string) string {
				switch k {
				case "HOME":
					return h.home
				case "XDG_RUNTIME_DIR":
					return filepath.Join(h.home, "run")
				}
				return ""
			},
			stdout: io.Discard, stderr: &stderr,
			authority: h.srv.AuthorityURL(), graphURL: h.srv.GraphURL(), http: h.srv.Client(), instant: true,
		})
	}()
	defer func() {
		cancel()
		<-done
	}()
	until := func(what string, ok func() bool) {
		t.Helper()
		for i := 0; i < 300; i++ {
			if ok() {
				return
			}
			time.Sleep(20 * time.Millisecond)
		}
		t.Fatalf("%s: %s / %s", what, h.stdout.String(), stderr.String())
	}
	until("need-login before signing in", func() bool {
		return h.run("ctl", "status") == 0 && strings.Contains(h.stdout.String(), `"state":"need-login"`)
	})
	if code := h.run("ctl", "login"); code != 0 || !strings.Contains(h.stdout.String(), h.srv.UserCode) {
		t.Fatalf("ctl login: %d %s %s", code, h.stdout.String(), h.stderr.String())
	}
	until("signed in", func() bool {
		h.run("ctl", "status")
		return strings.Contains(h.stdout.String(), `"loginResult":"ok"`) && !strings.Contains(h.stdout.String(), `"need-login"`)
	})
	until("the drive after signing in", func() bool {
		b, err := os.ReadFile(filepath.Join(mnt, "hello.txt"))
		return err == nil && string(b) == "hi"
	})
}

// ~/OneDrive already holding files (another client's folder, the user's own): never mounted over —
// they would be hidden while the mount runs.
func TestMountRefusesFolderWithFiles(t *testing.T) {
	h := newHarness(t)
	h.writeConfig(t, `{"clientId":"`+h.srv.ClientID+`"}`)
	mnt := t.TempDir()
	if err := os.WriteFile(filepath.Join(mnt, "mine.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	// audit 6.159.10 R3-2 / F-21 / UX-3: a cause that a restart does not fix ends with 2 (the service does
	// not start it again every 10 s) and is kept for Settings, said in words there
	if code := h.run("mount", mnt); code != 2 || !strings.Contains(h.stderr.String(), "not empty") {
		t.Fatalf("%d %s", code, h.stderr.String())
	}
	if b, err := os.ReadFile(filepath.Join(mnt, "mine.txt")); err != nil || string(b) != "x" {
		t.Fatal("the user's file")
	}
	b, err := os.ReadFile(filepath.Join(h.home, ".local/state/hoangducdt/onedrive", "start-error.json"))
	if err != nil || !strings.Contains(string(b), `"reason":"not-empty"`) || !strings.Contains(string(b), mnt) {
		t.Fatalf("%s %v", b, err)
	}
}

// 6.160.7: the contents on the disk of the folder. Their disk not there: it does not start over an empty
// place (what was not sent is only there), makes nothing under the mount point, and says why.
func TestMountWaitsForTheDiskOfTheContents(t *testing.T) {
	h := newHarness(t)
	dir := filepath.Join(t.TempDir(), "disk", "OneDrive")
	h.writeConfig(t, `{"clientId":"`+h.srv.ClientID+`","mountDir":"`+dir+`"}`)
	state := filepath.Join(h.home, ".local/state/hoangducdt/onedrive")
	if err := os.MkdirAll(state, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(state, "files-place.json"), []byte(`{"dir":"`+place.Beside(dir)+`","root":"/not/mounted"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if code := h.run("mount"); code != exitPermanent {
		t.Fatalf("%d %s", code, h.stderr.String())
	}
	b, _ := os.ReadFile(filepath.Join(state, startErrorFile))
	if !strings.Contains(string(b), `"reason":"disk"`) || !strings.Contains(string(b), place.Beside(dir)) {
		t.Fatalf("%s", b)
	}
	if _, err := os.Stat(filepath.Dir(dir)); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("a folder was made where the disk belongs")
	}
}

// mount without a folder: the one chosen in Settings (onedrive.json mountDir), made when missing
func TestMountUsesChosenFolder(t *testing.T) {
	h := newHarness(t)
	dir := filepath.Join(t.TempDir(), "chosen")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "x"), nil, 0o644); err != nil {
		t.Fatal(err)
	}
	h.writeConfig(t, `{"clientId":"`+h.srv.ClientID+`","mountDir":"`+dir+`"}`)
	if code := h.run("mount"); code != 2 || !strings.Contains(h.stderr.String(), dir+" is not empty") {
		t.Fatalf("%d %s", code, h.stderr.String())
	}
}

// audit 6.160.8 R1-21: the file picked for one's own Google application was let through on two strings found
// in it (a cut file, a source file quoting them): copied, then the daemon stopped on "no-client". Read as the
// daemon reads it, before it is copied.
func TestClientCheck(t *testing.T) {
	h := newHarness(t)
	f := filepath.Join(t.TempDir(), "c.json")
	for _, c := range []struct {
		text string
		code int
	}{
		{`{"installed":{"client_id":"x.apps.googleusercontent.com","client_secret":"s"}}`, 0},
		{`{"installed":{"client_id":"x`, 1},                // cut
		{`// "installed" "client_id" in a source file`, 1}, // the two strings, not the file
		{`{"web":{"client_id":"x"}}`, 1},
	} {
		_ = os.WriteFile(f, []byte(c.text), 0o600)
		if got := h.run("--account", "gdrive", "client-check", f); got != c.code {
			t.Fatalf("%q: %d %s", c.text, got, h.stderr.String())
		}
	}
}

// audit 6.160.8 R3c-L2: a second `mount` of a running drive went through its folder checks before the lock
// and wrote its own start-error.json over the running daemon's (a held folder: "not-empty"). The lock first.
func TestSecondMountDoesNotOverwriteStartError(t *testing.T) {
	h := newHarness(t)
	h.writeConfig(t, `{"clientId":"`+h.srv.ClientID+`"}`)
	state := filepath.Join(h.home, ".local/state/hoangducdt/onedrive")
	if err := os.MkdirAll(state, 0o700); err != nil {
		t.Fatal(err)
	}
	f, err := os.OpenFile(filepath.Join(state, "lock"), os.O_RDWR|os.O_CREATE, 0o600)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		t.Fatal(err)
	}
	mnt := t.TempDir() // (the running daemon's mount, files in it)
	if err := os.WriteFile(filepath.Join(mnt, "a.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	if code := h.run("mount", mnt); code != 1 || !strings.Contains(h.stderr.String(), "another sell-onedrive") {
		t.Fatalf("%d %s", code, h.stderr.String())
	}
	if _, err := os.Stat(filepath.Join(state, startErrorFile)); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("the running daemon's start-error.json written over")
	}
}

// audit 6.160.8 N8: unmount-stale (the unit's ExecStopPost) takes off the mount last made only if it is dead;
// a live folder (never a mount, or another's) is left as it is, the record goes either way.
func TestUnmountStaleLeavesALiveFolder(t *testing.T) {
	h := newHarness(t)
	h.writeConfig(t, `{"clientId":"`+h.srv.ClientID+`"}`)
	state := filepath.Join(h.home, ".local/state/hoangducdt/onedrive")
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "mine.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(state, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(state, mountedFile), []byte(dir), 0o600); err != nil {
		t.Fatal(err)
	}
	if code := h.run("unmount-stale"); code != 0 {
		t.Fatalf("%d %s", code, h.stderr.String())
	}
	if b, err := os.ReadFile(filepath.Join(dir, "mine.txt")); err != nil || string(b) != "x" {
		t.Fatal("a live folder touched")
	}
	if _, err := os.Stat(filepath.Join(state, mountedFile)); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("record kept")
	}
	if code := h.run("unmount-stale"); code != 0 { // (none kept: nothing to do)
		t.Fatalf("%d", code)
	}
}

// audit 6.160.8.10 F4: a folder inside another drive's contents was made (MkdirAll) before place refused it —
// an empty folder left in that drive's data, and the reason given was another one's. Refused first, said so.
func TestRefusedFolderIsNotMade(t *testing.T) {
	h := newHarness(t)
	h.writeConfig(t, `{"clientId":"`+h.srv.ClientID+`"}`)
	other := t.TempDir()
	if err := os.WriteFile(filepath.Join(other, ".sell-place"), []byte("gdrive:x\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	dir := filepath.Join(other, "sub", "OneDrive")
	done := make(chan int, 1)
	go func() { done <- h.run("mount", dir) }()
	select {
	case code := <-done:
		if code == 0 {
			t.Fatal("mounted inside another drive's contents")
		}
	case <-time.After(20 * time.Second): // (mounted there: taken off, said)
		_ = exec.Command("fusermount3", "-uz", dir).Run()
		t.Fatal("mounted inside another drive's contents")
	}
	if _, err := os.Stat(filepath.Join(other, "sub")); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("made: %v", err)
	}
	b, err := os.ReadFile(filepath.Join(h.home, ".local/state/hoangducdt/onedrive", startErrorFile))
	if err != nil || !strings.Contains(string(b), `"reason":"inside"`) {
		t.Fatalf("%s %v", b, err)
	}
}

// audit 6.160.8.10 F7: another account's store that could not be cleared (ResetIfMarked failing) ended the
// daemon with 1 and said nothing to Settings — "not running", no reason. Its reason is kept now.
func TestResetRefusedIsSaid(t *testing.T) {
	h := newHarness(t)
	h.writeConfig(t, `{"clientId":"`+h.srv.ClientID+`"}`)
	paths, err := config.PathsOf(func(k string) string {
		if k == "HOME" {
			return h.home
		}
		return ""
	}, config.OneDrive)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(paths.DBFile(), "x"), 0o700); err != nil { // (a store that cannot go)
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(paths.StateDir, daemon.ResetMarker), nil, 0o600); err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	done := make(chan int, 1)
	go func() { done <- h.run("mount", dir) }()
	select {
	case code := <-done:
		if code == 0 {
			t.Fatal("ran on another account's store")
		}
	case <-time.After(20 * time.Second):
		_ = exec.Command("fusermount3", "-uz", dir).Run()
		t.Fatal("ran on another account's store")
	}
	if b, err := os.ReadFile(filepath.Join(paths.StateDir, startErrorFile)); err != nil || !strings.Contains(string(b), `"reason":"other"`) {
		t.Fatalf("not said: %s %v", b, err)
	}
}
