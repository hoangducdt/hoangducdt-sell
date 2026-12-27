package bus

import (
	"bufio"
	"bytes"
	"errors"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestMessageRoundTrip(t *testing.T) {
	m := &Message{kind: kindCall, serial: 7, Path: "/a", Interface: "b.c", Member: "D", Destination: "e.f", Sig: "sabuasv(so)a{sv}",
		Body: []any{"chữ", []any{true, false}, uint32(9), []string{"x", "y"}, Variant{"ao", []string{"/p"}}, []any{"q", "/r"}, map[string]Variant{"k": {"t", uint64(1) << 40}}}}
	b, err := m.encode()
	if err != nil {
		t.Fatal(err)
	}
	got, err := readMessage(bytes.NewReader(b))
	if err != nil {
		t.Fatal(err)
	}
	want := []any{"chữ", []any{true, false}, uint32(9), []any{"x", "y"}, Variant{"ao", []any{"/p"}}, []any{"q", "/r"}, []any{[]any{"k", Variant{"t", uint64(1) << 40}}}}
	if !reflect.DeepEqual(got.Body, want) || got.Path != "/a" || got.Member != "D" || got.serial != 7 {
		t.Fatalf("%#v", got)
	}
}

func TestWrongTypesAreRefused(t *testing.T) {
	for _, m := range []*Message{{Sig: "s", Body: []any{1}}, {Sig: "s"}, {Sig: "", Body: []any{"x"}}, {Sig: "a", Body: []any{"x"}}, {Sig: "v", Body: []any{Variant{"ss", "x"}}}, {Sig: "{sv}", Body: []any{"x"}}} {
		if _, err := m.encode(); err == nil {
			t.Errorf("%q %v was accepted", m.Sig, m.Body)
		}
	}
}

func TestDeepSignatureIsRefused(t *testing.T) {
	if _, _, err := next(strings.Repeat("a", 200) + "s"); err == nil {
		t.Fatal("accepted")
	}
}

func FuzzReadMessage(f *testing.F) {
	for _, m := range []*Message{{kind: kindSignal, serial: 1, Path: "/a", Interface: "b", Member: "C", Sig: "sa{sv}as", Body: []any{"x", map[string]Variant{"A": {"(so)", []any{"1", "/o"}}}, []string{}}},
		{kind: kindReturn, serial: 2, reply: 1, Sig: "v", Body: []any{Variant{"b", true}}}} {
		b, err := m.encode()
		if err != nil {
			f.Fatal(err)
		}
		f.Add(b)
	}
	f.Fuzz(func(t *testing.T, b []byte) {
		_, _ = readMessage(bytes.NewReader(b))
	})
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
	return socket
}

func TestAgainstRealBus(t *testing.T) {
	socket := privateBus(t)
	server, err := Dial(socket, func(m *Message) (string, []any, error) {
		switch m.Member {
		case "Echo":
			return m.Sig, m.Body, nil
		case "Refuse":
			return "", nil, &Error{"x.y.No", "never"}
		}
		return "", nil, errors.New("plain")
	}, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer server.Close()
	if err := server.Own("x.y.Z"); err != nil {
		t.Fatal(err)
	}
	signals := make(chan *Message, 8)
	client, err := Dial(socket, nil, func(m *Message) { signals <- m })
	if err != nil {
		t.Fatal(err)
	}
	if err := client.Own("x.y.Z"); err == nil {
		t.Fatal("two owners")
	}
	r, err := client.Call("x.y.Z", "/o", "x.y", "Echo", "sas", "một", []string{"a"})
	if err != nil || !reflect.DeepEqual(r, []any{"một", []any{"a"}}) {
		t.Fatal(r, err)
	}
	var named *Error
	if _, err := client.Call("x.y.Z", "/o", "x.y", "Refuse", ""); !errors.As(err, &named) || named.Name != "x.y.No" {
		t.Fatal(err)
	}
	if err := client.Watch("type='signal',member='NameOwnerChanged',arg0='x.y.Z'"); err != nil {
		t.Fatal(err)
	}
	server.Close()
	for {
		select {
		case m := <-signals:
			if m.Member == "NameOwnerChanged" && m.Body[0] == "x.y.Z" {
				client.Close()
				if _, err := client.Call("x.y.Z", "/o", "x.y", "Echo", ""); err == nil {
					t.Fatal("a closed connection answered")
				}
				return
			}
		case <-time.After(5 * time.Second):
			t.Fatal("no signal")
		}
	}
}
