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
	if _, _, err := next(strings.Repeat("a", 300) + "s"); err == nil {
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
	deep := strings.Repeat("a", 30) + strings.Repeat("(", 30) + "s" + strings.Repeat(")", 30)
	for _, bad := range []*Message{
		{Sig: "s", Body: []any{strings.Repeat("x", 5<<20)}},
		{Sig: deep, Body: []any{[]any{}}},
	} {
		stranger, err := Dial(socket, nil, nil)
		if err != nil {
			t.Fatal(err)
		}
		bad.kind, bad.Destination, bad.Path, bad.Interface, bad.Member = kindCall, "x.y.Z", "/o", "x.y", "Echo"
		wait := make(chan *Message, 1)
		if err := stranger.send(bad, wait); err != nil {
			t.Fatal(bad.Sig, err)
		}
		select {
		case <-wait:
		case <-time.After(5 * time.Second):
			t.Fatal("no answer to", bad.Sig)
		}
		stranger.Close()
		select {
		case <-server.Done:
			t.Fatalf("%.40q closed the service", bad.Sig)
		default:
		}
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

func TestTooManyCallsAreRefused(t *testing.T) {
	socket := privateBus(t)
	hold := make(chan struct{})
	server, err := Dial(socket, func(*Message) (string, []any, error) { <-hold; return "", nil, nil }, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer server.Close()
	defer close(hold)
	if err := server.Own("x.y.Z"); err != nil {
		t.Fatal(err)
	}
	client, err := Dial(socket, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	for range maxCalls {
		if err := client.send(&Message{kind: kindCall, Destination: "x.y.Z", Path: "/o", Member: "Wait"}, make(chan *Message, 1)); err != nil {
			t.Fatal(err)
		}
	}
	var named *Error
	if _, err := client.Call("x.y.Z", "/o", "x.y", "Wait", ""); !errors.As(err, &named) || !strings.HasSuffix(named.Name, "LimitsExceeded") {
		t.Fatal(err)
	}
}

func TestAnUnknownTypeIsSkippedWhole(t *testing.T) {
	var stream []byte
	for i, sig := range []string{"u", "s"} {
		body := []any{uint32(0)}
		if sig == "s" {
			body = []any{"after"}
		}
		b, err := (&Message{kind: kindCall, serial: uint32(i + 1), Path: "/a", Member: "B", Sig: sig, Body: body}).encode()
		if err != nil {
			t.Fatal(err)
		}
		stream = append(stream, bytes.Replace(b, []byte("\x01g\x00\x01u\x00"), []byte("\x01g\x00\x01h\x00"), 1)...)
	}
	in := bytes.NewReader(stream)
	first, err := readMessage(in)
	if err != nil || !first.unread || first.serial != 1 {
		t.Fatal(first, err)
	}
	if second, err := readMessage(in); err != nil || second.unread || second.Body[0] != "after" {
		t.Fatal(second, err)
	}
}
