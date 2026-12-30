package mpris

import (
	"bufio"
	"encoding/json"
	"io"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"github.com/godbus/dbus/v5"
)

func bus(t *testing.T) string {
	t.Helper()
	if _, err := exec.LookPath("dbus-daemon"); err != nil {
		t.Skip("no dbus-daemon")
	}
	socket := filepath.Join(t.TempDir(), "bus")
	cmd := exec.Command("dbus-daemon", "--session", "--nofork", "--nopidfile", "--address=unix:path="+socket, "--print-address")
	out, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = cmd.Process.Kill(); _ = cmd.Wait() })
	if _, err := bufio.NewReader(out).ReadString('\n'); err != nil {
		t.Fatal(err)
	}
	return "unix:path=" + socket
}

func dial(t *testing.T, addr string) *dbus.Conn {
	t.Helper()
	c, err := dbus.Connect(addr)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = c.Close() })
	return c
}

type rig struct {
	obj  dbus.BusObject
	in   *io.PipeWriter
	out  *bufio.Reader
	sig  chan *dbus.Signal
	done chan error
}

func start(t *testing.T) *rig {
	t.Helper()
	addr := bus(t)
	svc, cli := dial(t, addr), dial(t, addr)
	inR, inW := io.Pipe()
	outR, outW := io.Pipe()
	r := &rig{in: inW, out: bufio.NewReader(outR), sig: make(chan *dbus.Signal, 20), done: make(chan error, 1)}
	if err := cli.AddMatchSignal(dbus.WithMatchObjectPath(ObjectPath)); err != nil {
		t.Fatal(err)
	}
	cli.Signal(r.sig)
	go func() { r.done <- Serve(svc, "t.instance1", inR, outW) }()
	t.Cleanup(func() { _ = inW.Close(); _ = outR.Close() })
	r.obj = cli.Object(Prefix+"t.instance1", ObjectPath)
	r.eventually(t, func() bool { return r.obj.Call("org.freedesktop.DBus.Peer.Ping", 0).Err == nil })
	return r
}

func (r *rig) eventually(t *testing.T, ok func() bool) {
	t.Helper()
	for range 200 {
		if ok() {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("never happened")
}

func (r *rig) tell(t *testing.T, line string) {
	t.Helper()
	if _, err := io.WriteString(r.in, line+"\n"); err != nil {
		t.Fatal(err)
	}
}

func (r *rig) get(t *testing.T, name string) any {
	t.Helper()
	v, err := r.obj.GetProperty(playIface + "." + name)
	if err != nil {
		t.Fatal(name, err)
	}
	return v.Value()
}

func (r *rig) heard(t *testing.T, member string) []any {
	t.Helper()
	limit := time.After(5 * time.Second)
	for {
		select {
		case s := <-r.sig:
			if s.Name == member {
				return s.Body
			}
		case <-limit:
			t.Fatal("no", member)
		}
	}
}

func (r *rig) said(t *testing.T) map[string]any {
	t.Helper()
	line, err := r.out.ReadString('\n')
	if err != nil {
		t.Fatal(err)
	}
	m := map[string]any{}
	if err := json.Unmarshal([]byte(line), &m); err != nil {
		t.Fatal(err)
	}
	return m
}

const playing = `{"playing":true,"loaded":true,"uri":"file:///a.mp3","title":"A","artist":"B","length":60000,"position":10000,"rate":2,"volume":0.5,"loop":"one","next":true,"seekable":true}`

func TestStateIsShownAndPositionMovesByItself(t *testing.T) {
	r := start(t)
	if r.get(t, "PlaybackStatus") != "Stopped" || r.get(t, "CanPlay") != false {
		t.Fatal("an empty player must be stopped")
	}
	r.tell(t, playing)
	body := r.heard(t, propIface+".PropertiesChanged")
	changed := body[1].(map[string]dbus.Variant)
	if body[0] != playIface || changed["PlaybackStatus"].Value() != "Playing" || changed["LoopStatus"].Value() != "Track" {
		t.Fatal(body)
	}
	if _, told := changed["Position"]; told {
		t.Fatal("Position must never be announced")
	}
	meta := r.get(t, "Metadata").(map[string]dbus.Variant)
	if meta["mpris:length"].Value() != int64(60000000) || meta["xesam:title"].Value() != "A" || meta["xesam:artist"].Value().([]string)[0] != "B" {
		t.Fatal(meta)
	}
	a := r.get(t, "Position").(int64)
	time.Sleep(100 * time.Millisecond)
	b := r.get(t, "Position").(int64)
	if a < 10000000 || b-a < 150000 || b > 20000000 {
		t.Fatal("position", a, b)
	}
	r.tell(t, `not json`)
	r.tell(t, `{"loaded":true,"uri":"file:///a.mp3","position":5000,"length":60000,"rate":2,"seekable":true,"seeked":true}`)
	if at := r.heard(t, playIface+".Seeked")[0]; at != int64(5000000) {
		t.Fatal(at)
	}
	if r.get(t, "Position") != int64(5000000) || r.get(t, "PlaybackStatus") != "Paused" {
		t.Fatal("a paused player must stand still")
	}
}

func TestCallsReachThePlayer(t *testing.T) {
	r := start(t)
	r.tell(t, playing)
	r.heard(t, propIface+".PropertiesChanged")
	track := r.get(t, "Metadata").(map[string]dbus.Variant)["mpris:trackid"].Value().(dbus.ObjectPath)
	call := func(method string, args ...any) {
		t.Helper()
		r.obj.Go(method, dbus.FlagNoReplyExpected, nil, args...)
	}
	call(playIface + ".PlayPause")
	if r.said(t)["do"] != "toggle" {
		t.Fatal("PlayPause")
	}
	call(playIface+".Seek", int64(-60000000))
	if m := r.said(t); m["do"] != "seek" || m["to"] != 0.0 {
		t.Fatal(m)
	}
	call(playIface+".Seek", int64(60000000))
	if m := r.said(t); m["do"] != "next" {
		t.Fatal(m)
	}
	call(playIface+".SetPosition", dbus.ObjectPath("/old/track"), int64(1000000))
	call(playIface+".SetPosition", track, int64(90000000))
	call(playIface+".SetPosition", track, int64(30000000))
	if m := r.said(t); m["do"] != "seek" || m["to"] != 30000.0 {
		t.Fatal("a stale track or a place past the end must be ignored", m)
	}
	call(propIface+".Set", playIface, "Volume", dbus.MakeVariant(3.0))
	if m := r.said(t); m["do"] != "volume" || m["to"] != 1.0 {
		t.Fatal(m)
	}
	call(propIface+".Set", playIface, "LoopStatus", dbus.MakeVariant("Playlist"))
	if m := r.said(t); m["do"] != "loop" || m["to"] != "list" {
		t.Fatal(m)
	}
	if err := r.obj.Call(propIface+".Set", 0, playIface, "CanPlay", dbus.MakeVariant(false)).Err; err == nil {
		t.Fatal("CanPlay is read only")
	}
	if err := r.obj.Call(propIface+".Get", 0, playIface, "Nope").Err; err == nil {
		t.Fatal("an unknown property must fail")
	}
}

func TestStoppedIsNotPaused(t *testing.T) {
	r := start(t)
	is := func(want string) {
		t.Helper()
		r.eventually(t, func() bool { return r.get(t, "PlaybackStatus") == want })
	}
	r.tell(t, playing)
	is("Playing")
	r.obj.Go(playIface+".Stop", dbus.FlagNoReplyExpected, nil)
	if r.said(t)["do"] != "stop" {
		t.Fatal("Stop")
	}
	r.tell(t, `{"loaded":true,"stopped":true,"uri":"file:///a.mp3","length":60000,"rate":1,"seekable":true}`)
	is("Stopped")
	if r.get(t, "CanPlay") != true || r.get(t, "Position") != int64(0) {
		t.Fatal("a stopped song can be played again from the start")
	}
	r.tell(t, `{"loaded":true,"uri":"file:///a.mp3","length":60000,"rate":1,"seekable":true}`)
	is("Paused")
	r.tell(t, playing)
	is("Playing")
}

func TestItEndsWithItsInput(t *testing.T) {
	r := start(t)
	_ = r.in.Close()
	select {
	case err := <-r.done:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("still there after the player closed")
	}
}
