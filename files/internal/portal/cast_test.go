package portal

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"

	"github.com/godbus/dbus/v5"
	"github.com/godbus/dbus/v5/prop"
)

type fakeShare struct {
	mu    sync.Mutex
	asks  []ShareAsk
	keys  []string
	keep  bool
	hang  bool
	wants chan struct{}
}

func (f *fakeShare) Share(ctx context.Context, a ShareAsk) (ShareAnswer, bool, error) {
	f.mu.Lock()
	f.asks = append(f.asks, a)
	keys, keep, hang := f.keys, f.keep, f.hang
	f.mu.Unlock()
	if hang {
		close(f.wants)
		<-ctx.Done()
		return ShareAnswer{}, false, nil
	}
	return ShareAnswer{Keys: keys, Keep: keep}, keys != nil, nil
}

func (f *fakeShare) Monitors(context.Context) ([]Source, error) {
	return []Source{{Key: "mDP-1", Kind: kindMonitor, App: "DP-1", Title: "LG"}, {Key: "mDP-3", Kind: kindMonitor, App: "DP-3", Title: "LG"}}, nil
}

func (f *fakeShare) answers(keys ...string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.keys = keys
}

func (f *fakeShare) first() ShareAsk {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.asks[0]
}

func (f *fakeShare) asked() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.asks)
}

type niri struct {
	c     *dbus.Conn
	calls chan string
}

func (n niri) GetWindows() (map[uint64]map[string]dbus.Variant, *dbus.Error) {
	w := func(app, title string) map[string]dbus.Variant {
		return map[string]dbus.Variant{"app-id": dbus.MakeVariant(app + ".desktop"), "title": dbus.MakeVariant(title)}
	}
	return map[uint64]map[string]dbus.Variant{7: w("firefox", "Tab"), 9: w("kitty", "sh"), 10: w("kitty", "sh")}, nil
}

func (n niri) CreateSession(map[string]dbus.Variant) (dbus.ObjectPath, *dbus.Error) {
	return "/org/gnome/Mutter/ScreenCast/Session/u1", nil
}

type niriSession struct{ niri }

func (n niriSession) record(what string, props map[string]dbus.Variant) (dbus.ObjectPath, *dbus.Error) {
	n.calls <- what + " " + props["cursor-mode"].String()
	return "/org/gnome/Mutter/ScreenCast/Stream/u1", nil
}

func (n niriSession) RecordMonitor(name string, props map[string]dbus.Variant) (dbus.ObjectPath, *dbus.Error) {
	return n.record("monitor "+name, props)
}

func (n niriSession) RecordWindow(props map[string]dbus.Variant) (dbus.ObjectPath, *dbus.Error) {
	return n.record("window "+props["window-id"].String(), props)
}

func (n niriSession) Start() *dbus.Error {
	_ = n.c.Emit("/org/gnome/Mutter/ScreenCast/Stream/u1", mutterStream+".PipeWireStreamAdded", uint32(42))
	return nil
}

func (n niriSession) Stop() *dbus.Error {
	n.calls <- "stop"
	return nil
}

func fakeNiri(t *testing.T, addr string) niri {
	t.Helper()
	n := niri{dial(t, addr), make(chan string, 20)}
	_ = n.c.Export(n, mutterPath, mutterBus)
	_ = n.c.Export(n, shellPath, shellBus)
	_ = n.c.Export(niriSession{n}, "/org/gnome/Mutter/ScreenCast/Session/u1", mutterSession)
	if _, err := prop.Export(n.c, "/org/gnome/Mutter/ScreenCast/Stream/u1", prop.Map{mutterStream: {"Parameters": {Value: map[string]dbus.Variant{
		"position": dbus.MakeVariant(struct{ X, Y int32 }{0, 0}), "size": dbus.MakeVariant(struct{ W, H int32 }{800, 600})}}}}); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{mutterBus, shellBus} {
		if _, err := n.c.RequestName(name, dbus.NameFlagDoNotQueue); err != nil {
			t.Fatal(err)
		}
	}
	return n
}

func heard(t *testing.T, n niri, want string) {
	t.Helper()
	select {
	case got := <-n.calls:
		if got != want {
			t.Fatalf("niri heard %q, not %q", got, want)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("niri never heard " + want)
	}
}

const frontend = "org.freedesktop.portal.Desktop"

type client struct {
	t *testing.T
	c *dbus.Conn
}

func (x client) call(method string, args ...any) (uint32, map[string]dbus.Variant) {
	x.t.Helper()
	call := x.c.Object(BusName, ObjectPath).Call(method, 0, args...)
	if call.Err != nil {
		x.t.Fatal(method, call.Err)
	}
	return call.Body[0].(uint32), call.Body[1].(map[string]dbus.Variant)
}

const (
	req  = dbus.ObjectPath("/org/freedesktop/portal/desktop/request/1_1/a")
	sess = dbus.ObjectPath("/org/freedesktop/portal/desktop/session/1_1/a")
)

func (x client) cast(opts map[string]dbus.Variant) (uint32, map[string]dbus.Variant) {
	x.t.Helper()
	if code, _ := x.call(castInterface+".CreateSession", req, sess, "app", none()); code != 0 {
		x.t.Fatal("no session")
	}
	if code, _ := x.call(castInterface+".SelectSources", req, sess, "app", opts); code != 0 {
		x.t.Fatal("sources refused")
	}
	return x.call(castInterface+".Start", req, sess, "app", "", none())
}

func setup(t *testing.T, share *fakeShare) (client, niri, *Service, string) {
	addr := privateBus(t)
	n := fakeNiri(t, addr)
	svc, err := Start(dial(t, addr), &fakePicker{}, nil, share, 200*time.Millisecond)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(svc.Stop)
	x := client{t, dial(t, addr)}
	if _, err := x.c.RequestName(frontend, dbus.NameFlagDoNotQueue); err != nil {
		t.Fatal(err)
	}
	return x, n, svc, addr
}

func over(t *testing.T, svc *Service) {
	t.Helper()
	select {
	case <-svc.Done():
	case <-time.After(5 * time.Second):
		t.Fatal("the service stayed after the sharing ended")
	}
}

func TestOneWindowIsSharedAndTheChoiceIsRememberedOnlyWhenAsked(t *testing.T) {
	share := &fakeShare{keys: []string{"w7"}, keep: true}
	x, n, svc, _ := setup(t, share)
	code, res := x.cast(map[string]dbus.Variant{"types": dbus.MakeVariant(uint32(3)), "cursor_mode": dbus.MakeVariant(uint32(4)), "persist_mode": dbus.MakeVariant(uint32(2))})
	if code != 0 || res["streams"].Signature().String() != "a(ua{sv})" || res["restore_data"].Signature().String() != "(suv)" || res["persist_mode"].Value() != uint32(2) {
		t.Fatal(code, res, res["streams"].Signature(), res["restore_data"].Signature())
	}
	heard(t, n, "window @t 7 @u 2")
	var streams []stream
	if err := dbus.Store([]any{res["streams"].Value()}, &streams); err != nil || len(streams) != 1 || streams[0].Node != 42 || streams[0].Props["source_type"].Value() != kindWindow || fmt.Sprint(streams[0].Props["size"].Value()) != "[800 600]" {
		t.Fatal(streams, err)
	}
	if a := share.first(); len(a.Sources) != 5 || !a.Keep || a.Multiple || a.App != "app" {
		t.Fatalf("%+v", a)
	}
	select {
	case <-svc.Done():
		t.Fatal("left while sharing")
	case <-time.After(500 * time.Millisecond):
	}
	if err := x.c.Object(BusName, sess).Call(sessionInterface+".Close", 0).Err; err != nil {
		t.Fatal(err)
	}
	heard(t, n, "stop")
	var back kept
	if err := dbus.Store([]any{res["restore_data"].Value()}, &back); err != nil {
		t.Fatal(err)
	}
	code, _ = x.cast(map[string]dbus.Variant{"types": dbus.MakeVariant(uint32(3)), "persist_mode": dbus.MakeVariant(uint32(2)), "restore_data": dbus.MakeVariant(back)})
	if code != 0 || share.asked() != 1 {
		t.Fatal("asked again although the choice was kept", code, share.asked())
	}
	heard(t, n, "window @t 7 @u 0")
	_ = x.c.Object(BusName, sess).Call(sessionInterface+".Close", 0)
	heard(t, n, "stop")
	over(t, svc)
}

func TestABrowserPreviewIsHandedOnOnceWithoutASecondQuestion(t *testing.T) {
	share := &fakeShare{keys: []string{"w7"}}
	x, n, _, _ := setup(t, share)
	ask := func(back any) (uint32, map[string]dbus.Variant) {
		opts := map[string]dbus.Variant{"types": dbus.MakeVariant(uint32(3)), "persist_mode": dbus.MakeVariant(uint32(1))}
		if back != nil {
			opts["restore_data"] = dbus.MakeVariant(back)
		}
		return x.cast(opts)
	}
	end := func() {
		_ = x.c.Object(BusName, sess).Call(sessionInterface+".Close", 0)
		heard(t, n, "stop")
	}
	code, res := ask(nil)
	if code != 0 || res["persist_mode"].Value() != uint32(1) || res["restore_data"].Signature().String() != "(suv)" {
		t.Fatal("the browser cannot go on from its preview", code, res)
	}
	heard(t, n, "window @t 7 @u 0")
	end()
	var back kept
	if err := dbus.Store([]any{res["restore_data"].Value()}, &back); err != nil {
		t.Fatal(err)
	}
	if text := fmt.Sprint(back.Data.Value()); strings.Contains(text, "title") || strings.Contains(text, "w7") {
		t.Fatal("the pass says what was shared", text)
	}
	code, res = ask(back)
	if code != 0 || share.asked() != 1 || res["restore_data"].Value() != nil || res["persist_mode"].Value() != uint32(0) {
		t.Fatal("asked again, or the pass was renewed", code, share.asked(), res)
	}
	heard(t, n, "window @t 7 @u 0")
	end()
	if code, _ = ask(back); code != 0 || share.asked() != 2 {
		t.Fatal("the pass worked twice", code, share.asked())
	}
	heard(t, n, "window @t 7 @u 0")
	end()
}

func TestStoppingTheShareFromOutsideKillsThePass(t *testing.T) {
	share := &fakeShare{keys: []string{"w7"}}
	x, n, _, _ := setup(t, share)
	opts := map[string]dbus.Variant{"types": dbus.MakeVariant(uint32(3)), "persist_mode": dbus.MakeVariant(uint32(1))}
	code, res := x.cast(opts)
	if code != 0 {
		t.Fatal(code)
	}
	heard(t, n, "window @t 7 @u 0")
	gone := make(chan *dbus.Signal, 4)
	if err := x.c.AddMatchSignal(dbus.WithMatchInterface(sessionInterface)); err != nil {
		t.Fatal(err)
	}
	x.c.Signal(gone)
	if err := n.c.Emit("/org/gnome/Mutter/ScreenCast/Session/u1", mutterSession+".Closed"); err != nil {
		t.Fatal(err)
	}
	select {
	case <-gone:
	case <-time.After(5 * time.Second):
		t.Fatal("the app was not told")
	}
	var back kept
	if err := dbus.Store([]any{res["restore_data"].Value()}, &back); err != nil {
		t.Fatal(err)
	}
	opts["restore_data"] = dbus.MakeVariant(back)
	if code, _ = x.cast(opts); code != 0 || share.asked() != 2 {
		t.Fatal("shared again without asking after the user pressed stop", code, share.asked())
	}
}

func TestAPassEndsSoonAfterItsPreviewAndIsForOneApp(t *testing.T) {
	now := time.Now()
	fresh := func() *Cast {
		return &Cast{passes: map[string]*pass{"open": {app: "a", keys: []string{"w7"}}, "just": {app: "a", keys: []string{"w7"}, closed: now.Add(-time.Second)}, "late": {app: "a", keys: []string{"w7"}, closed: now.Add(-passLife - time.Second)}}}
	}
	for _, x := range []struct {
		code, app string
		want      int
	}{{"open", "a", 1}, {"just", "a", 1}, {"late", "a", 0}, {"open", "b", 0}, {"none", "a", 0}, {"", "a", 0}} {
		c := fresh()
		if got := c.redeem(x.code, x.app, now); len(got) != x.want {
			t.Error(x, got)
		}
		if got := c.redeem(x.code, "a", now); len(got) != 0 {
			t.Error("used twice", x)
		}
		if c.passes["late"] != nil {
			t.Error("an old pass stays in memory")
		}
	}
}

func TestNothingIsSharedWithoutAChoice(t *testing.T) {
	share := &fakeShare{}
	x, n, svc, _ := setup(t, share)
	if code, res := x.cast(none()); code != 1 || len(res) != 0 {
		t.Fatal(code, res)
	}
	if len(share.first().Sources) != 2 {
		t.Fatal("windows were offered to an app that asked for screens")
	}
	share.answers("mDP-1", "mDP-3")
	if code, _ := x.cast(none()); code != 2 {
		t.Fatal("two screens went to an app that takes one")
	}
	share.answers("mDP-9")
	if code, _ := x.cast(none()); code != 2 {
		t.Fatal("an unknown screen was accepted")
	}
	for len(n.calls) > 0 {
		if got := <-n.calls; got != "stop" {
			t.Fatal(got)
		}
	}
	over(t, svc)
}

func TestSharingStopsWhenTheAskerLeavesAndOnlyTheAskerControlsIt(t *testing.T) {
	share := &fakeShare{keys: []string{"mDP-3"}}
	x, n, svc, addr := setup(t, share)
	if code, res := x.cast(none()); code != 0 || res["persist_mode"].Value() != uint32(0) || res["restore_data"].Value() != nil {
		t.Fatal(code, res)
	}
	heard(t, n, "monitor DP-3 @u 0")
	other := client{t, dial(t, addr)}
	if err := other.c.Object(BusName, ObjectPath).Call(castInterface+".Start", 0, req, sess, "app", "", none()).Err; err == nil {
		t.Fatal("another program started somebody else's session")
	}
	if err := other.c.Object(BusName, sess).Call(sessionInterface+".Close", 0).Err; err == nil {
		t.Fatal("another program closed somebody else's session")
	}
	if len(n.calls) != 0 {
		t.Fatal("niri was told to stop")
	}
	_ = x.c.Close()
	heard(t, n, "stop")
	over(t, svc)
}

func TestClosingTheRequestClosesTheChooser(t *testing.T) {
	share := &fakeShare{hang: true, wants: make(chan struct{})}
	x, _, svc, _ := setup(t, share)
	go func() {
		<-share.wants
		_ = x.c.Object(BusName, req).Call(RequestInterface+".Close", 0)
	}()
	if code, _ := x.cast(none()); code != 1 {
		t.Fatal(code)
	}
	over(t, svc)
}

func TestNiriEndingTheCastTellsTheApp(t *testing.T) {
	x, n, svc, _ := setup(t, &fakeShare{keys: []string{"mDP-1"}})
	if err := x.c.AddMatchSignal(dbus.WithMatchInterface(sessionInterface)); err != nil {
		t.Fatal(err)
	}
	ch := make(chan *dbus.Signal, 9)
	x.c.Signal(ch)
	if code, _ := x.cast(none()); code != 0 {
		t.Fatal(code)
	}
	_ = n.c.Emit("/org/gnome/Mutter/ScreenCast/Session/u1", mutterSession+".Closed")
	for {
		select {
		case s := <-ch:
			if s.Name != sessionInterface+".Closed" {
				continue
			}
			over(t, svc)
			return
		case <-time.After(5 * time.Second):
			t.Fatal("the app was not told")
		}
	}
}

func TestOnlyThePortalServiceIsAnswered(t *testing.T) {
	share := &fakeShare{keys: []string{"mDP-1", "a"}}
	x, n, _, addr := setup(t, share)
	home := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", home)
	other := client{t, dial(t, addr)}
	again := map[string]dbus.Variant{"restore_data": dbus.MakeVariant(kept{vendor, 1, dbus.MakeVariant(`[{"key":"mDP-1","kind":1,"app":"DP-1","title":"LG"}]`)})}
	for _, c := range []struct {
		method string
		args   []any
	}{
		{castInterface + ".CreateSession", []any{req, sess, "app", none()}},
		{castInterface + ".SelectSources", []any{req, sess, "app", again}},
		{castInterface + ".Start", []any{req, sess, "app", "", none()}},
		{shotInterface + ".Screenshot", []any{req, "app", "", none()}},
		{shotInterface + ".PickColor", []any{req, "app", "", none()}},
		{paperInterface + ".SetWallpaperURI", []any{req, "app", "", "file:///x.png", none()}},
		{backInterface + ".EnableAutostart", []any{"org.x.App", true, []string{"x"}, uint32(0)}},
		{backInterface + ".GetAppState", nil},
		{usbInterface + ".AcquireDevices", []any{req, "", "app", []usbDevice{{"a", none(), none()}}, none()}},
	} {
		if err := other.c.Object(BusName, ObjectPath).Call(c.method, 0, c.args...).Err; err == nil {
			t.Error(c.method, "answered a program that is not the portal service")
		}
	}
	if left, _ := os.ReadDir(home); len(left) != 0 || share.asked() != 0 || len(n.calls) != 0 {
		t.Fatal(left, share.asked(), len(n.calls))
	}
	if code, _ := x.cast(again); code != 0 {
		t.Fatal(code)
	}
}

func TestRecallNeedsTheSameSingleMatch(t *testing.T) {
	now := []Source{{Key: "w1", Kind: 2, App: "kitty", Title: "sh"}, {Key: "w2", Kind: 2, App: "kitty", Title: "sh"}, {Key: "w3", Kind: 2, App: "ff", Title: "a"}, {Key: "mA", Kind: 1, App: "A"}}
	got := func(multiple bool, old ...Source) string {
		var k []string
		for _, s := range recall(old, now, multiple) {
			k = append(k, s.Key)
		}
		return strings.Join(k, ",")
	}
	ff, a := Source{Kind: 2, App: "ff", Title: "a"}, Source{Kind: 1, App: "A"}
	if got(false, ff) != "w3" || got(true, ff, a) != "w3,mA" || got(false, ff, a) != "" || got(true, ff, ff) != "" || got(false, Source{Kind: 2, App: "kitty", Title: "sh"}) != "" || got(false) != "" {
		t.Fatal("wrong match")
	}
}

func TestMonitorsComeFromNiriAndOffOnesAreLeftOut(t *testing.T) {
	got, err := monitors([]byte(`{"DP-3":{"make":"LG","model":"X","logical":{"width":1,"height":2}},"DP-1":{"make":"","model":"Y","logical":{"width":1,"height":2}},"HDMI-A-1":{"make":"Z","model":"","logical":null}}`))
	if err != nil || !reflect.DeepEqual(got, []Source{{Key: "mDP-1", Kind: 1, App: "DP-1", Title: "Y"}, {Key: "mDP-3", Kind: 1, App: "DP-3", Title: "LG X"}}) {
		t.Fatal(got, err)
	}
}

var us dbus.Sender

func desk(t *testing.T, share *fakeShare) (*Desk, *[][]string) {
	t.Helper()
	conn := dial(t, privateBus(t))
	svc, err := Start(conn, &fakePicker{}, nil, share, time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := conn.RequestName(frontend, dbus.NameFlagDoNotQueue); err != nil {
		t.Fatal(err)
	}
	us = dbus.Sender(conn.Names()[0])
	t.Cleanup(svc.Stop)
	home := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", filepath.Join(home, "conf"))
	t.Setenv("HOME", home)
	var ran [][]string
	return &Desk{svc: svc, share: share, home: home, run: func(_ context.Context, argv ...string) error { ran = append(ran, argv); return nil }}, &ran
}

func TestScreenshotsTakeTheChosenScreen(t *testing.T) {
	share := &fakeShare{keys: []string{"mDP-3"}}
	d, ran := desk(t, share)
	code, res, _ := shots{d}.Screenshot(us, req, "app", "", map[string]dbus.Variant{"interactive": dbus.MakeVariant(true)})
	uri, _ := res["uri"].Value().(string)
	if code != 0 || !strings.HasPrefix(uri, "file:///") || strings.Contains(uri, " ") || (*ran)[0][1] != "-o" || (*ran)[0][2] != "DP-3" {
		t.Fatal(code, res, *ran)
	}
	share.keys = nil
	if code, _, _ := (shots{d}).Screenshot(us, req, "app", "", map[string]dbus.Variant{"interactive": dbus.MakeVariant(true)}); code != 1 || len(*ran) != 1 {
		t.Fatal("a refused picture was taken")
	}
}

func TestWallpaperIsAskedForCopiedAndSet(t *testing.T) {
	share := &fakeShare{keys: []string{}}
	d, ran := desk(t, share)
	src := filepath.Join(d.home, "x")
	if err := os.WriteFile(src, []byte("\x89PNG\r\n\x1a\nrest"), 0o600); err != nil {
		t.Fatal(err)
	}
	if code, _ := (papers{d}).SetWallpaperURI(us, req, "app", "", "file://"+src, none()); code != 0 {
		t.Fatal(code)
	}
	at := (*ran)[0][len((*ran)[0])-1]
	if b, err := os.ReadFile(at); err != nil || len(b) != 12 || filepath.Ext(at) != ".png" || share.asks[0].Image != at {
		t.Fatal(at, err)
	}
	share.keys = nil
	if code, _ := (papers{d}).SetWallpaperURI(us, req, "app", "", "file://"+src, none()); code != 1 {
		t.Fatal(code)
	}
	if left, _ := os.ReadDir(filepath.Dir(at)); len(left) != 1 {
		t.Fatal("the refused picture stayed")
	}
	if err := os.WriteFile(src, []byte("#!/bin/sh"), 0o600); err != nil {
		t.Fatal(err)
	}
	if code, _ := (papers{d}).SetWallpaperURI(us, req, "app", "", "file://"+src, none()); code != 2 {
		t.Fatal("not a picture, yet taken")
	}
}

func TestAutostartWritesOnlyItsOwnFile(t *testing.T) {
	d, _ := desk(t, &fakeShare{})
	at := filepath.Join(d.home, "conf/autostart/org.x.App.desktop")
	if ok, _ := (backs{d}).EnableAutostart(us, "org.x.App", true, []string{"flatpak", "run", "a b", "100%$x"}, 0); !ok {
		t.Fatal("refused")
	}
	b, _ := os.ReadFile(at)
	if !strings.Contains(string(b), "\nExec=\"flatpak\" \"run\" \"a b\" \"100%%\\\\$x\"\n") {
		t.Fatalf("%s", b)
	}
	if ok, _ := (backs{d}).EnableAutostart(us, "org.x.App", false, nil, 0); ok {
		t.Fatal("still on")
	}
	if _, err := os.Stat(at); err == nil {
		t.Fatal("not removed")
	}
	if err := os.WriteFile(at, []byte("mine"), 0o600); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"org.x.App", "../../x", "", "a/b"} {
		if ok, _ := (backs{d}).EnableAutostart(us, id, true, []string{"x"}, 0); ok {
			t.Fatal(id)
		}
	}
	if ok, _ := (backs{d}).EnableAutostart(us, "org.x.B", true, []string{"a\nb"}, 0); ok {
		t.Fatal("a line break was accepted")
	}
	if b, _ := os.ReadFile(at); string(b) != "mine" {
		t.Fatal("the user's own file was changed")
	}
	dir, victim := filepath.Dir(at), filepath.Join(d.home, "victim")
	if err := errors.Join(os.WriteFile(victim, []byte("keep"), 0o600), os.Symlink(victim, filepath.Join(dir, "org.x.C.desktop.new")), os.WriteFile(filepath.Join(dir, "org.x.D.desktop"), []byte("unreadable"), 0o000)); err != nil {
		t.Fatal(err)
	}
	if ok, _ := (backs{d}).EnableAutostart(us, "org.x.C", true, []string{"x"}, 0); !ok {
		t.Fatal("refused")
	}
	if b, _ := os.ReadFile(victim); string(b) != "keep" {
		t.Fatal("wrote through a planted link")
	}
	if ok, _ := (backs{d}).EnableAutostart(us, "org.x.D", true, []string{"x"}, 0); ok {
		t.Fatal("replaced a file it could not read")
	}
}

func TestUsbGivesOnlyTheTickedDevicesAndNoMoreThanAsked(t *testing.T) {
	share := &fakeShare{keys: []string{"b"}}
	x, _, _, _ := setup(t, share)
	info := map[string]dbus.Variant{"device-file": dbus.MakeVariant("/dev/bus/usb/001/002"), "properties": dbus.MakeVariant(map[string]dbus.Variant{"ID_VENDOR": dbus.MakeVariant("Acme"), "ID_MODEL": dbus.MakeVariant("Key_2")})}
	devices := []usbDevice{{"a", info, none()}, {"b", info, map[string]dbus.Variant{"writable": dbus.MakeVariant(true)}}}
	code, res := x.call(usbInterface+".AcquireDevices", req, "", "app", devices, none())
	if code != 0 || res["devices"].Signature().String() != "a(sa{sv})" || fmt.Sprint(res["devices"].Value()) != "[[b map[writable:true]]]" {
		t.Fatal(code, res)
	}
	if s := share.first().Sources[0]; s.Title != "Acme Key 2" || s.App != "/dev/bus/usb/001/002" {
		t.Fatalf("%+v", s)
	}
	share.answers()
	if code, _ := x.call(usbInterface+".AcquireDevices", req, "", "app", devices, none()); code != 1 {
		t.Fatal(code)
	}
}

func TestLookSettings(t *testing.T) {
	if name, v, ok := lookOf("accent-color", "blue"); !ok || name != "accent-color" || v.Signature().String() != "(ddd)" {
		t.Fatal(name, v)
	}
	if _, v, _ := lookOf("enable-animations", "false"); v.Value() != uint32(1) {
		t.Fatal(v)
	}
	if _, _, ok := lookOf("accent-color", ""); ok {
		t.Fatal("no value, yet reported")
	}
	if !wanted(nil) || !wanted([]string{"org.freedesktop.*"}) || !wanted([]string{appearance}) || wanted([]string{"org.gnome.desktop.interface"}) {
		t.Fatal("namespaces")
	}
}

func TestFallbackKeepsTheTypesOfFiltersAndChoices(t *testing.T) {
	wire := [][]any{{"Ảnh", [][]any{{uint32(0), "*.png"}}}}
	m := retyped(map[string]dbus.Variant{"filters": dbus.MakeVariant(wire), "current_filter": dbus.MakeVariant(wire[0]), "choices": dbus.MakeVariant([][]any{{"enc", "utf8"}}), "writable": dbus.MakeVariant(true)})
	for k, want := range map[string]string{"filters": "a(sa(us))", "current_filter": "(sa(us))", "choices": "a(ss)", "writable": "b"} {
		if got := m[k].Signature().String(); got != want {
			t.Errorf("%s is %s, not %s", k, got, want)
		}
	}
}

func TestTheServiceLeavesWithNiriEvenWhileAppearanceIsFollowed(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "gsettings"), []byte("#!/bin/sh\n[ \"$1\" = monitor ] && exec sleep 50\nexit 1\n"), 0o700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", dir+":"+os.Getenv("PATH"))
	x, n, svc, _ := setup(t, &fakeShare{})
	if err := x.c.Object(BusName, ObjectPath).Call(setInterface+".ReadAll", 0, []string{}).Err; err != nil {
		t.Fatal(err)
	}
	select {
	case <-svc.Done():
		t.Fatal("left although changes of appearance are followed")
	case <-time.After(500 * time.Millisecond):
	}
	_ = n.c.Close()
	over(t, svc)
}

func TestPortalProcess(t *testing.T) {
	addr := os.Getenv("SELL_TEST_PORTAL")
	if addr == "" {
		t.Skip("started by TestNoChildOutlivesTheService")
	}
	if _, err := Start(dial(t, addr), App{Script: os.Getenv("SELL_TEST_SCRIPT")}, nil, App{Script: os.Getenv("SELL_TEST_SCRIPT")}, time.Hour); err != nil {
		t.Fatal(err)
	}
	time.Sleep(time.Minute)
}

func TestNoChildOutlivesTheService(t *testing.T) {
	addr, dir := privateBus(t), t.TempDir()
	child := "#!/bin/sh\necho $$ > " + dir + "/$(basename $0).pid\nexec sleep 50\n"
	for name, text := range map[string]string{"gsettings": "#!/bin/sh\n[ \"$1\" = monitor ] || exit 1\n" + child[10:], "chooser": child} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(text), 0o700); err != nil {
			t.Fatal(err)
		}
	}
	cmd := exec.Command(os.Args[0], "-test.run=^TestPortalProcess$")
	cmd.Env = append(os.Environ(), "SELL_TEST_PORTAL="+addr, "SELL_TEST_SCRIPT="+filepath.Join(dir, "chooser"), "PATH="+dir+":"+os.Getenv("PATH"))
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	c := dial(t, addr)
	for i, up := 0, false; i < 200 && !up; i++ {
		_ = c.BusObject().Call("org.freedesktop.DBus.NameHasOwner", 0, BusName).Store(&up)
		time.Sleep(50 * time.Millisecond)
	}
	if err := c.Object(BusName, ObjectPath).Call(setInterface+".ReadAll", 0, []string{}).Err; err != nil {
		t.Fatal(err)
	}
	c.Object(BusName, ObjectPath).Go(Interface+".OpenFile", 0, nil, req, "app", "", "t", none())
	pids := map[string]int{}
	for i := 0; i < 100 && len(pids) < 2; i++ {
		for _, name := range []string{"gsettings", "chooser"} {
			b, _ := os.ReadFile(filepath.Join(dir, name+".pid"))
			if pid, err := strconv.Atoi(strings.TrimSpace(string(b))); err == nil {
				pids[name] = pid
			}
		}
		time.Sleep(50 * time.Millisecond)
	}
	_ = cmd.Process.Signal(syscall.SIGTERM)
	_ = cmd.Wait()
	if len(pids) != 2 {
		t.Fatal(pids)
	}
	for name, pid := range pids {
		alive := true
		for i := 0; i < 40 && alive; i++ {
			stat, err := os.ReadFile("/proc/" + strconv.Itoa(pid) + "/stat")
			alive = err == nil && !strings.Contains(string(stat), ") Z ")
			time.Sleep(50 * time.Millisecond)
		}
		if alive {
			t.Error(name, "stayed behind")
			_ = syscall.Kill(pid, syscall.SIGKILL)
		}
	}
}

func TestAParkedSessionAsksAgainAfterTheUserStops(t *testing.T) {
	share := &fakeShare{keys: []string{"w7"}}
	x, n, _, _ := setup(t, share)
	opts := map[string]dbus.Variant{"types": dbus.MakeVariant(uint32(3)), "persist_mode": dbus.MakeVariant(uint32(1))}
	code, res := x.cast(opts)
	if code != 0 {
		t.Fatal(code)
	}
	heard(t, n, "window @t 7 @u 0")
	var back kept
	if err := dbus.Store([]any{res["restore_data"].Value()}, &back); err != nil {
		t.Fatal(err)
	}
	const parked = dbus.ObjectPath("/org/freedesktop/portal/desktop/session/1_1/b")
	const req2 = dbus.ObjectPath("/org/freedesktop/portal/desktop/request/1_1/b")
	opts["restore_data"] = dbus.MakeVariant(back)
	if c, _ := x.call(castInterface+".CreateSession", req2, parked, "app", none()); c != 0 {
		t.Fatal("no second session")
	}
	if c, _ := x.call(castInterface+".SelectSources", req2, parked, "app", opts); c != 0 {
		t.Fatal("refused")
	}
	gone := make(chan *dbus.Signal, 4)
	_ = x.c.AddMatchSignal(dbus.WithMatchInterface(sessionInterface))
	x.c.Signal(gone)
	if err := n.c.Emit("/org/gnome/Mutter/ScreenCast/Session/u1", mutterSession+".Closed"); err != nil {
		t.Fatal(err)
	}
	select {
	case <-gone:
	case <-time.After(5 * time.Second):
		t.Fatal("not told")
	}
	c, _ := x.call(castInterface+".Start", req2, parked, "app", "", none())
	if c != 0 {
		t.Fatal(c)
	}
	heard(t, n, "window @t 7 @u 0")
	if share.asked() != 2 {
		t.Fatal("shared again without asking, after the user pressed stop")
	}
}
