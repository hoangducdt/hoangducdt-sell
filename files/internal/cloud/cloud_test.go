package cloud

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"net"
	"os"
	"path/filepath"
	"syscall"
	"testing"
	"time"

	"golang.org/x/sys/unix"
)

func tagged(t *testing.T) string {
	f := filepath.Join(t.TempDir(), "tệp")
	if err := os.WriteFile(f, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := unix.Setxattr(f, State, []byte("available"), 0); errors.Is(err, syscall.ENOTSUP) {
		t.Skip("no user xattrs here")
	} else if err != nil {
		t.Fatal(err)
	}
	return f
}

func TestReadGivesTheStateAndWhetherItIsKept(t *testing.T) {
	f := tagged(t)
	if s, k := Read(f); s != "available" || k {
		t.Fatal(s, k)
	}
	_ = unix.Setxattr(f, Pinned, []byte("1"), 0)
	if s, k := Read(f); s != "available" || !k {
		t.Fatal(s, k)
	}
	plain := filepath.Join(t.TempDir(), "plain")
	_ = os.WriteFile(plain, nil, 0o600)
	if s, k := Read(plain); s != "" || k {
		t.Fatal(s, k)
	}
}

func TestApplyKeepsStopsKeepingAndFreesUp(t *testing.T) {
	f := tagged(t)
	if err := Apply(f, "pin"); err != nil {
		t.Fatal(err)
	}
	if _, k := Read(f); !k {
		t.Fatal("not kept")
	}
	if err := Apply(f, "unpin"); err != nil {
		t.Fatal(err)
	}
	if _, k := Read(f); k {
		t.Fatal("still kept")
	}
	if err := Apply(f, "free"); err != nil {
		t.Fatal(err)
	}
	if s, _ := Read(f); s != "online" {
		t.Fatal(s)
	}
	if err := Apply(f, "nuke"); err == nil {
		t.Fatal("unknown action accepted")
	}
	plain := filepath.Join(t.TempDir(), "plain")
	_ = os.WriteFile(plain, nil, 0o600)
	if err := Apply(plain, "pin"); !errors.Is(err, ErrNotCloud) {
		t.Fatal("a file off the cloud drive was tagged:", err)
	}
}

func TestKeptMeansFilesNotUploadedYet(t *testing.T) {
	if !errors.Is(busy(syscall.EBUSY), ErrKept) || busy(nil) != nil || errors.Is(busy(syscall.EIO), ErrKept) {
		t.Fatal("EBUSY must read as kept")
	}
}

func TestAccountByMountType(t *testing.T) {
	mounts := "sell-onedrive /home/u/OneDrive fuse.onedrive rw 0 0\nsell-gdrive /home/u/Google\\040Drive fuse.gdrive rw 0 0\n"
	for path, want := range map[string]string{
		"/home/u/OneDrive/a.txt":     "onedrive",
		"/home/u/Google Drive/b.txt": "gdrive",
		"/home/u/Google Drive":       "gdrive",
		"/home/u/Google Drive2/c":    "onedrive",
	} {
		if got := Account(path, mounts); got != want {
			t.Fatal(path, got)
		}
	}
}

func TestOnFuseIsFalseForAPlainFolder(t *testing.T) {
	if OnFuse(t.TempDir()) {
		t.Fatal("temp dir is not FUSE")
	}
}

func serve(t *testing.T, answer string) (string, chan map[string]any) {
	sock := filepath.Join(t.TempDir(), "hoangducdt", "onedrive.sock")
	_ = os.MkdirAll(filepath.Dir(sock), 0o700)
	l, err := net.Listen("unix", sock)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { l.Close() })
	got := make(chan map[string]any, 1)
	go func() {
		c, err := l.Accept()
		if err != nil {
			return
		}
		defer c.Close()
		line, _ := bufio.NewReader(c).ReadBytes('\n')
		var r map[string]any
		_ = json.Unmarshal(line, &r)
		got <- r
		_, _ = c.Write([]byte(answer + "\n"))
	}()
	return sock, got
}

func TestAskSendsOneLineAndReadsTheResult(t *testing.T) {
	sock, got := serve(t, `{"ok":true,"result":{"url":"https://example.org/s/1"}}`)
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	url, err := Link(ctx, sock, "shareEdit", "/home/u/OneDrive/a b.txt")
	if err != nil || url != "https://example.org/s/1" {
		t.Fatal(url, err)
	}
	if r := <-got; r["cmd"] != "shareEdit" || r["path"] != "/home/u/OneDrive/a b.txt" {
		t.Fatal(r)
	}
}

func TestAskReportsARefusalAndAMissingDrive(t *testing.T) {
	sock, _ := serve(t, `{"ok":false,"error":"not signed in"}`)
	if _, err := Link(t.Context(), sock, "web", "/x"); err == nil {
		t.Fatal("refusal read as a link")
	}
	if _, err := Link(t.Context(), filepath.Join(t.TempDir(), "none.sock"), "web", "/x"); err == nil {
		t.Fatal("no daemon read as a link")
	}
	sock2, _ := serve(t, `{"ok":true,"result":{"url":"javascript:alert(1)"}}`)
	if _, err := Link(t.Context(), sock2, "web", "/x"); err == nil {
		t.Fatal("a link that is not https was passed on")
	}
	if _, err := Link(t.Context(), sock2, "pin", "/x"); err == nil {
		t.Fatal("a command that gives no link was sent")
	}
}

func TestSocketPathFollowsTheAccount(t *testing.T) {
	mounts := "sell-gdrive /home/u/GoogleDrive fuse.gdrive rw 0 0\n"
	if p := SocketPath("/run/user/1000", "/home/u/GoogleDrive/x", mounts); p != "/run/user/1000/hoangducdt/gdrive.sock" {
		t.Fatal(p)
	}
	if p := SocketPath("", "/x", mounts); p != "" {
		t.Fatal(p)
	}
}

func TestStatusPassesTheDaemonAnswerOn(t *testing.T) {
	sock, got := serve(t, `{"ok":true,"result":{"state":"ok","queue":{"upload":2}}}`)
	raw, err := Status(t.Context(), sock)
	if err != nil {
		t.Fatal(err)
	}
	var s map[string]any
	if json.Unmarshal(raw, &s) != nil || s["state"] != "ok" {
		t.Fatal(string(raw))
	}
	if r := <-got; r["cmd"] != "status" {
		t.Fatal(r)
	}
}
