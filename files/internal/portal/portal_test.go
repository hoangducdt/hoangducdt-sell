package portal

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os/exec"
	"path/filepath"
	"reflect"
	"sync"
	"testing"
	"time"

	"github.com/godbus/dbus/v5"
)

func filterOf(name string, rules ...Rule) Filter { return Filter{Name: name, Rules: rules} }

func TestAskFromOpenFileOptions(t *testing.T) {
	png := filterOf("Ảnh", Rule{0, "*.png"}, Rule{1, "image/jpeg"})
	all := filterOf("Mọi tệp", Rule{0, "*"})
	opts := map[string]dbus.Variant{
		"accept_label":   dbus.MakeVariant("_Mở"),
		"multiple":       dbus.MakeVariant(true),
		"filters":        dbus.MakeVariant([]Filter{png, all}),
		"current_filter": dbus.MakeVariant(all),
		"current_folder": dbus.MakeVariant([]byte("/home/u/Ảnh\x00")),
		"choices":        dbus.MakeVariant([]Choice{{ID: "enc", Label: "Mã hoá", Default: "utf8"}}),
	}
	got, _ := json.Marshal(askFrom("OpenFile", "Chọn ảnh", opts))
	want := `{"mode":"open","title":"Chọn ảnh","label":"_Mở","multiple":true,"filters":[{"name":"Ảnh","rules":[[0,"*.png"],[1,"image/jpeg"]]},{"name":"Mọi tệp","rules":[[0,"*"]]}],"filter":1,"folder":"/home/u/%E1%BA%A2nh"}`
	if string(got) != want {
		t.Fatalf("%s", got)
	}
}

func TestAskFromSaveOptions(t *testing.T) {
	a := askFrom("SaveFile", "", map[string]dbus.Variant{"current_file": dbus.MakeVariant([]byte("/tmp/d/b c.txt\x00"))})
	if a.Mode != "save" || a.Folder != "/tmp/d" || a.Name != "b c.txt" || a.Filter != -1 {
		t.Fatalf("%+v", a)
	}
	a = askFrom("SaveFile", "", map[string]dbus.Variant{"current_name": dbus.MakeVariant("x.txt"), "current_file": dbus.MakeVariant([]byte("/tmp/d/old.txt\x00"))})
	if a.Name != "x.txt" {
		t.Fatalf("the app's name wins over the old file's name: %+v", a)
	}
	extra := filterOf("Văn bản", Rule{1, "text/plain"})
	a = askFrom("SaveFile", "", map[string]dbus.Variant{"current_filter": dbus.MakeVariant(extra)})
	if len(a.Filters) != 1 || a.Filter != 0 {
		t.Fatalf("a current filter missing from the list is added: %+v", a)
	}
	a = askFrom("SaveFiles", "", map[string]dbus.Variant{"files": dbus.MakeVariant([][]byte{[]byte("a.txt\x00"), []byte("../x\x00"), []byte("b\xff\x00")})})
	if a.Mode != "saveFiles" || !reflect.DeepEqual(a.Files, []string{"a.txt", "b%FF"}) {
		t.Fatalf("%+v", a)
	}
	if a := askFrom("OpenFile", "", map[string]dbus.Variant{"current_folder": dbus.MakeVariant([]byte("rel\x00")), "multiple": dbus.MakeVariant("yes")}); a.Folder != "" || a.Multiple {
		t.Fatalf("a relative folder and a wrongly typed option are dropped: %+v", a)
	}
}

func TestResultsCarryURIsFilterAndChoiceDefaults(t *testing.T) {
	png := filterOf("Ảnh", Rule{0, "*.png"})
	opts := map[string]dbus.Variant{"filters": dbus.MakeVariant([]Filter{png}), "choices": dbus.MakeVariant([]Choice{{ID: "enc", Label: "Mã hoá", Default: "utf8"}})}
	a := askFrom("OpenFile", "", opts)
	r, ok := resultsFrom(a, Answer{URIs: []string{"file:///h/a%20b.png"}, Filter: 0}, opts)
	if !ok || !reflect.DeepEqual(r["uris"].Value(), []string{"file:///h/a%20b.png"}) {
		t.Fatalf("%v", r)
	}
	if got := r["current_filter"].Value(); !reflect.DeepEqual(got, png) {
		t.Fatalf("%#v", got)
	}
	if sig := r["choices"].Signature().String(); sig != "a(ss)" {
		t.Fatalf("choices must be a(ss), got %s", sig)
	}
	if sig := r["current_filter"].Signature().String(); sig != "(sa(us))" {
		t.Fatalf("current_filter must be (sa(us)), got %s", sig)
	}
	if got := fmt.Sprint(r["choices"].Value()); got != "[{enc utf8}]" {
		t.Fatal(got)
	}
	for _, bad := range [][]string{nil, {"http://x/y"}, {"file:///a\nb"}, {"file://host/a"}} {
		if _, ok := resultsFrom(a, Answer{URIs: bad}, opts); ok {
			t.Errorf("%q was accepted", bad)
		}
	}
}

func privateBus(t *testing.T) string {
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

type fakePicker struct {
	mu     sync.Mutex
	asked  []Ask
	answer Answer
	chosen bool
	err    error
	wait   bool
}

func (f *fakePicker) Pick(ctx context.Context, a Ask) (Answer, bool, error) {
	f.mu.Lock()
	f.asked = append(f.asked, a)
	wait := f.wait
	f.mu.Unlock()
	if wait {
		<-ctx.Done()
		return Answer{}, false, nil
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.answer, f.chosen, f.err
}

func (f *fakePicker) setChosen(v bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.chosen = v
}

func (f *fakePicker) firstMode() string {
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.asked) == 0 {
		return ""
	}
	return f.asked[0].Mode
}

type fakeGnome struct{ calls chan string }

func (g *fakeGnome) OpenFile(handle dbus.ObjectPath, app, parent, title string, opts map[string]dbus.Variant) (uint32, map[string]dbus.Variant, *dbus.Error) {
	g.calls <- title
	return 0, map[string]dbus.Variant{"uris": dbus.MakeVariant([]string{"file:///from/gnome"})}, nil
}

func call(t *testing.T, c *dbus.Conn, method, title string, opts map[string]dbus.Variant) (uint32, map[string]dbus.Variant) {
	t.Helper()
	var code uint32
	var res map[string]dbus.Variant
	err := c.Object(BusName, ObjectPath).Call(Interface+"."+method, 0, dbus.ObjectPath("/org/freedesktop/portal/desktop/request/1_1/t"), "app.id", "", title, opts).Store(&code, &res)
	if err != nil {
		t.Fatal(err)
	}
	return code, res
}

func TestServiceOnARealBus(t *testing.T) {
	addr := privateBus(t)
	pick := &fakePicker{answer: Answer{URIs: []string{"file:///h/x.txt"}, Filter: -1}, chosen: true}
	svc, err := Start(dial(t, addr), pick, nil, &fakeShare{}, time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Stop()
	client := dial(t, addr)

	code, res := call(t, client, "OpenFile", "Mở", nil)
	if code != 0 || !reflect.DeepEqual(res["uris"].Value(), []string{"file:///h/x.txt"}) || pick.firstMode() != "open" {
		t.Fatalf("%d %v %s", code, res, pick.firstMode())
	}

	pick.setChosen(false)
	if code, _ := call(t, client, "SaveFile", "Lưu", nil); code != 1 {
		t.Fatalf("closing the chooser is a cancel: %d", code)
	}

	var version uint32
	if err := client.Object(BusName, ObjectPath).StoreProperty(Interface+".version", &version); err != nil || version == 0 {
		t.Fatal(version, err)
	}
}

func TestCloseCancelsTheChooser(t *testing.T) {
	addr := privateBus(t)
	pick := &fakePicker{wait: true}
	svc, err := Start(dial(t, addr), pick, nil, &fakeShare{}, time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Stop()
	client := dial(t, addr)
	handle := dbus.ObjectPath("/org/freedesktop/portal/desktop/request/1_1/c")
	done := make(chan uint32, 1)
	go func() {
		var code uint32
		var res map[string]dbus.Variant
		_ = client.Object(BusName, ObjectPath).Call(Interface+".OpenFile", 0, handle, "a", "", "t", map[string]dbus.Variant{}).Store(&code, &res)
		done <- code
	}()
	deadline := time.Now().Add(5 * time.Second)
	for {
		if err := client.Object(BusName, handle).Call(RequestInterface+".Close", 0).Err; err == nil {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("the request object never appeared")
		}
		time.Sleep(20 * time.Millisecond)
	}
	select {
	case code := <-done:
		if code != 1 {
			t.Fatal(code)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("Close did not end the call")
	}
}

func TestAChooserThatCannotStartFallsBackToTheSystemOne(t *testing.T) {
	addr := privateBus(t)
	gnomeConn := dial(t, addr)
	g := &fakeGnome{calls: make(chan string, 1)}
	if err := gnomeConn.Export(g, ObjectPath, Interface); err != nil {
		t.Fatal(err)
	}
	if r, err := gnomeConn.RequestName("org.freedesktop.impl.portal.desktop.gnome", dbus.NameFlagDoNotQueue); err != nil || r != dbus.RequestNameReplyPrimaryOwner {
		t.Fatal(r, err)
	}
	pick := &fakePicker{err: errors.New("no display")}
	svc, err := Start(dial(t, addr), pick, []string{"org.freedesktop.impl.portal.desktop.missing", "org.freedesktop.impl.portal.desktop.gnome"}, &fakeShare{}, time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Stop()
	code, res := call(t, dial(t, addr), "OpenFile", "Mở qua gnome", nil)
	if code != 0 || !reflect.DeepEqual(res["uris"].Value(), []string{"file:///from/gnome"}) || <-g.calls != "Mở qua gnome" {
		t.Fatalf("%d %v", code, res)
	}
}

func TestIdleServiceStops(t *testing.T) {
	addr := privateBus(t)
	svc, err := Start(dial(t, addr), &fakePicker{}, nil, &fakeShare{}, 100*time.Millisecond)
	if err != nil {
		t.Fatal(err)
	}
	select {
	case <-svc.Done():
	case <-time.After(5 * time.Second):
		t.Fatal("an idle backend should leave")
	}
}

func TestServiceStopsWhenTheBusGoesAway(t *testing.T) {
	addr := privateBus(t)
	conn, err := dbus.Connect(addr)
	if err != nil {
		t.Fatal(err)
	}
	svc, err := Start(conn, &fakePicker{}, nil, &fakeShare{}, time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	_ = conn.Close()
	select {
	case <-svc.Done():
	case <-time.After(5 * time.Second):
		t.Fatal("a backend whose bus is gone must leave, not linger")
	}
}
