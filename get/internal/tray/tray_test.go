package tray

import (
	"bufio"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"github.com/godbus/dbus/v5"
)

type host struct{ came chan string }

func (h host) RegisterStatusNotifierItem(name string) *dbus.Error {
	h.came <- name
	return nil
}

func bus(t *testing.T) *dbus.Conn {
	t.Helper()
	if _, err := exec.LookPath("dbus-daemon"); err != nil {
		t.Skip("no dbus-daemon")
	}
	at := "unix:path=" + filepath.Join(t.TempDir(), "bus")
	p := exec.Command("dbus-daemon", "--session", "--nofork", "--nopidfile", "--address="+at, "--print-address")
	out, _ := p.StdoutPipe()
	if err := p.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { p.Process.Kill(); p.Wait() })
	if _, err := bufio.NewReader(out).ReadString('\n'); err != nil {
		t.Fatal(err)
	}
	t.Setenv("DBUS_SESSION_BUS_ADDRESS", at)
	c, err := dbus.Connect(at)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.Close() })
	return c
}

func next[T any](t *testing.T, ch chan T, what string) T {
	t.Helper()
	select {
	case v := <-ch:
		return v
	case <-time.After(5 * time.Second):
		t.Fatal("never: " + what)
		panic("")
	}
}

func TestTheIconIsShownFollowsTheTrayAndItsMenuWorks(t *testing.T) {
	c := bus(t)
	did := make(chan string, 9)
	face := Face{Title: "Tải xuống", Tip: "1 đang tải", Menu: []Entry{{Do: "open", Label: "Mở"}, {}, {Do: "pause", Label: "Dừng", Off: true}, {Do: "quit", Label: "Thoát"}}}
	tr, err := Open(face, func(s string) { did <- s })
	if err != nil {
		t.Fatal(err)
	}
	defer tr.Close()
	if tr.Held() || tr.Expected() {
		t.Fatal("held without a tray")
	}
	h := host{make(chan string, 9)}
	c.Export(h, "/StatusNotifierWatcher", watcher)
	c.RequestName(watcher, dbus.NameFlagDoNotQueue)
	name := next(t, h.came, "registered with a tray that came later")
	until(t, tr, true, "not held")
	icon, list := c.Object(name, itemPath), c.Object(name, menuPath)
	var all map[string]dbus.Variant
	if err := icon.Call(propIface+".GetAll", 0, itemIface).Store(&all); err != nil {
		t.Fatal(err)
	}
	if all["Title"].Value() != "Tải xuống" || all["IconName"].Value() != Icon || all["Menu"].Value() != menuPath || dbus.MakeVariant(tip{}).Signature().String() != "(sa(iiay)ss)" {
		t.Fatal(all)
	}
	var revision uint32
	var root node
	if err := list.Call(menuIface+".GetLayout", 0, int32(0), int32(-1), []string{}).Store(&revision, &root); err != nil {
		t.Fatal(err)
	}
	if len(root.Children) != 4 || dbus.MakeVariant(node{}).Signature().String() != "(ia{sv}av)" {
		t.Fatal(root)
	}
	for _, id := range []int32{3, 2, 9, 0, -1} {
		list.Call(menuIface+".Event", 0, id, "clicked", dbus.MakeVariant(""), uint32(0))
	}
	list.Call(menuIface+".Event", 0, int32(4), "clicked", dbus.MakeVariant(""), uint32(0))
	if got := next(t, did, "the quit entry"); got != "quit" {
		t.Fatal("an entry that is off or a line was taken: " + got)
	}
	icon.Call(itemIface+".Activate", 0, int32(0), int32(0))
	if got := next(t, did, "a click"); got != "open" {
		t.Fatal(got)
	}
	c.AddMatchSignal(dbus.WithMatchInterface(menuIface))
	seen := make(chan *dbus.Signal, 9)
	c.Signal(seen)
	face.Menu = []Entry{{Do: "open", Label: "Open"}}
	tr.Show(face)
	for s := range seen {
		if s.Name == menuIface+".LayoutUpdated" {
			if s.Body[0].(uint32) <= revision {
				t.Fatal("same revision")
			}
			break
		}
	}
	c.ReleaseName(watcher)
	until(t, tr, false, "still held after the tray left")
	if !tr.Expected() {
		t.Fatal("a tray that starts again finds nobody")
	}
	c.RequestName(watcher, dbus.NameFlagDoNotQueue)
	if again := next(t, h.came, "registered with the tray that started again"); again != name {
		t.Fatal(again)
	}
	until(t, tr, true, "not held by the tray that started again")
	tr.mu.Lock()
	tr.held, tr.lost = false, time.Now().Add(-comeBack)
	tr.mu.Unlock()
	if tr.Expected() {
		t.Fatal("waits for ever")
	}
}

func until(t *testing.T, tr *Tray, held bool, otherwise string) {
	t.Helper()
	for end := time.Now().Add(3 * time.Second); tr.Held() != held; time.Sleep(5 * time.Millisecond) {
		if time.Now().After(end) {
			t.Fatal(otherwise)
		}
	}
}

type deaf struct{ held chan bool }

func (d deaf) RegisterStatusNotifierItem(string) *dbus.Error {
	<-d.held
	return nil
}

func TestATrayThatDoesNotAnswerHoldsNothingUp(t *testing.T) {
	c := bus(t)
	d := deaf{make(chan bool)}
	defer close(d.held)
	c.Export(d, "/StatusNotifierWatcher", watcher)
	c.RequestName(watcher, dbus.NameFlagDoNotQueue)
	opened := make(chan *Tray, 1)
	go func() {
		tr, _ := Open(Face{}, func(string) {})
		opened <- tr
	}()
	tr := next(t, opened, "opened while the tray is silent")
	if tr.Held() {
		t.Fatal("held by a tray that never answered")
	}
	tr.Close()
}
