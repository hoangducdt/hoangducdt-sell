package main

import (
	"bufio"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"

	"github.com/godbus/dbus/v5"
	"sell-get/internal/queue"
)

const watcher = "org.kde.StatusNotifierWatcher"

type shell struct{ came chan string }

func (s shell) RegisterStatusNotifierItem(name string) *dbus.Error {
	s.came <- name
	return nil
}

func TestTheTrayTellsWhatIsGoingOn(t *testing.T) {
	jobs := []queue.View{{State: queue.Running, Size: 200, Got: 50, Rate: 2 << 20}, {State: queue.Running, Size: 200, Got: 150, Rate: 1 << 20}, {State: queue.Running, Seeding: true, Rate: 9 << 20}, {State: queue.Paused}}
	f := face(jobs, map[string]string{"busy": "Downloading"})
	if f.Tip != "Downloading: 2 · 3.0 MB/s · 50%" || f.Menu[3].Off || f.Menu[4].Off {
		t.Fatalf("%+v", f)
	}
	if f = face(append(jobs, queue.View{State: queue.Running}), nil); strings.Contains(f.Tip, "%") {
		t.Fatal("a share of an unknown size: " + f.Tip)
	}
	if f = face(nil, nil); !f.Menu[3].Off || !f.Menu[4].Off || f.Menu[6].Do != "quit" {
		t.Fatalf("%+v", f)
	}
}

func TestTheIconComesBackAfterTheShellRestartsAndAfterAnUpdate(t *testing.T) {
	if _, err := exec.LookPath("dbus-daemon"); err != nil {
		t.Skip("no dbus-daemon")
	}
	root := t.TempDir()
	run, _ := os.MkdirTemp("", "sg")
	defer os.RemoveAll(run)
	at := "unix:path=" + filepath.Join(run, "tray-bus")
	daemon := exec.Command("dbus-daemon", "--session", "--nofork", "--nopidfile", "--address="+at, "--print-address")
	out, _ := daemon.StdoutPipe()
	if err := daemon.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() { daemon.Process.Kill(); daemon.Wait() }()
	bufio.NewReader(out).ReadString('\n')
	c, err := dbus.Connect(at)
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	s := shell{make(chan string, 9)}
	c.Export(s, "/StatusNotifierWatcher", watcher)
	came := func(what string) string {
		t.Helper()
		select {
		case name := <-s.came:
			return name
		case <-time.After(10 * time.Second):
			t.Fatal("never: " + what)
			return ""
		}
	}
	c.RequestName(watcher, dbus.NameFlagDoNotQueue)

	program, state := filepath.Join(root, "sell-get"), filepath.Join(root, "state")
	body, err := os.ReadFile(os.Args[0])
	if err != nil {
		t.Fatal(err)
	}
	install := func() {
		if err := os.WriteFile(program+".new", body, 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.Rename(program+".new", program); err != nil {
			t.Fatal(err)
		}
	}
	install()
	w := windowOf(t, program, []string{"SELL_GET_AS_ITSELF=1", "HOME=" + root, "XDG_STATE_HOME=" + state, "XDG_RUNTIME_DIR=" + run, "DBUS_SESSION_BUS_ADDRESS=" + at, "PATH=/usr/bin:/bin", "GOCOVERDIR=" + root})
	defer func() {
		if pid := servicePid(t, state); pid != 0 {
			syscall.Kill(pid, syscall.SIGTERM)
		}
	}()
	w.say(map[string]any{"op": "list"})
	name := came("an icon")
	w.in.Close()
	w.cmd.Wait()
	time.Sleep(idleFor + time.Second)

	c.ReleaseName(watcher)
	time.Sleep(2 * time.Second)
	c.RequestName(watcher, dbus.NameFlagDoNotQueue)
	if again := came("the icon after the shell restarted"); again != name {
		t.Fatal("another service came: " + again)
	}

	install()
	if now := came("the icon after an update"); now == name {
		t.Fatal("still the old service")
	}
	time.Sleep(idleFor + 2*time.Second)
	if servicePid(t, state) == 0 {
		t.Fatal("the updated service left although its icon is shown")
	}
}
