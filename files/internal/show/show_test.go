package show

import (
	"bufio"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"testing"
	"time"

	"github.com/godbus/dbus/v5"
)

func TestFilesOfOneFolderShareAWindow(t *testing.T) {
	got := Items([]string{"file:///a/x%20y.zip", "http://h/z", "file:///b/c", "file:///a/%C4%91", "", "file:///"})
	want := []Window{{"/a", []string{"/a/x%20y.zip", "/a/%C4%91"}}, {"/b", []string{"/b/c"}}, {"/", nil}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("%q", got)
	}
	if got := Folders([]string{"file:///a/b/", "nope"}); !reflect.DeepEqual(got, []Window{{Folder: "/a/b"}}) {
		t.Fatalf("%q", got)
	}
}

func TestABrowserShowsAFileAndTheServiceStaysWhileTheWindowIsOpen(t *testing.T) {
	if _, err := exec.LookPath("dbus-daemon"); err != nil {
		t.Skip("no dbus-daemon")
	}
	dir := t.TempDir()
	at := "unix:path=" + filepath.Join(dir, "bus")
	daemon := exec.Command("dbus-daemon", "--session", "--nofork", "--nopidfile", "--address="+at, "--print-address")
	out, err := daemon.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := daemon.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = daemon.Process.Kill(); _ = daemon.Wait() })
	if _, err := bufio.NewReader(out).ReadString('\n'); err != nil {
		t.Fatal(err)
	}
	dial := func() *dbus.Conn {
		c, err := dbus.Connect(at)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = c.Close() })
		return c
	}
	script, log, held := filepath.Join(dir, "app.sh"), filepath.Join(dir, "log"), filepath.Join(dir, "held")
	if err := os.WriteFile(held, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	body := "#!/bin/sh\nprintf '%s|%s|%s|%s' \"$1\" \"$2\" \"$SELL_SHOW\" \"$XDG_ACTIVATION_TOKEN\" > '" + log + "'\nwhile [ -e '" + held + "' ]; do sleep 0.02; done\n"
	if err := os.WriteFile(script, []byte(body), 0o755); err != nil {
		t.Fatal(err)
	}
	s, err := Start(dial(), App(script), 150*time.Millisecond)
	if err != nil {
		t.Fatal(err)
	}
	if call := dial().Object(BusName, ObjectPath).Call(BusName+".ShowItems", 0, []string{"file:///tmp/a%20b.iso"}, "tok"); call.Err != nil {
		t.Fatal(call.Err)
	}
	select {
	case <-s.Finished():
		t.Fatal("left while a window was open")
	case <-time.After(500 * time.Millisecond):
	}
	if b, _ := os.ReadFile(log); string(b) != `files|/tmp|["/tmp/a%20b.iso"]|tok` {
		t.Fatalf("%s", b)
	}
	if err := os.Remove(held); err != nil {
		t.Fatal(err)
	}
	select {
	case <-s.Finished():
	case <-time.After(5 * time.Second):
		t.Fatal("never left")
	}
}
