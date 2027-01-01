package main

import (
	"bufio"
	"encoding/json"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"sell-login/internal/bus"
	"sell-login/internal/desk"
	"sell-login/internal/people"
)

func testServer(t *testing.T) *server {
	t.Helper()
	s := newServer(t.TempDir(), t.TempDir())
	s.people = people.Files{}
	s.perform = func([]desk.Action, int, desk.Mode, string) {}
	return s
}

func TestObjects(t *testing.T) {
	s := testServer(t)
	s.desk.Opened(desk.Login{ID: "3", User: "an", UID: 1000, VT: 7}, time.Now())
	get := func(path, iface, name string) any {
		sig, body, err := s.call(&bus.Message{Path: path, Interface: propsName, Member: "Get", Sig: "ss", Body: []any{iface, name}})
		if err != nil || sig != "v" {
			t.Fatal(path, name, sig, err)
		}
		return body[0].(bus.Variant).Value
	}
	if v := get(seatPath, seatName, "CanSwitch"); v != true {
		t.Fatal(v)
	}
	if v := get(managerPath+"/Session3", sessionName, "UserName"); v != "an" {
		t.Fatal(v)
	}
	if _, body, err := s.call(&bus.Message{Path: seatPath, Interface: introName, Member: "Introspect"}); err != nil || !strings.Contains(body[0].(string), "SwitchToGreeter") {
		t.Fatal(err)
	}
	for _, m := range []*bus.Message{
		{Path: "/x", Interface: introName, Member: "Introspect"},
		{Path: seatPath, Interface: propsName, Member: "Get", Sig: "ss", Body: []any{seatName, "Nope"}},
		{Path: seatPath, Interface: propsName, Member: "Set", Sig: "ssv", Body: []any{seatName, "CanSwitch", bus.Variant{Sig: "b", Value: true}}},
		{Path: seatPath, Interface: seatName, Member: "SwitchToGuest", Sig: "s", Body: []any{""}},
		{Path: seatPath, Interface: seatName, Member: "SwitchToUser", Sig: "s", Body: []any{""}},
		{Path: managerPath, Interface: seatName, Member: "SwitchToGreeter"},
	} {
		if _, _, err := s.call(m); err == nil {
			t.Errorf("%s %s was accepted", m.Path, m.Member)
		}
	}
}

func TestGreeterTalk(t *testing.T) {
	s := testServer(t)
	s.desk.Phase = desk.Starting
	s.desk.Opened(desk.Login{ID: "3", User: "an", VT: 7}, time.Now())
	if err := s.listen(); err != nil {
		t.Fatal(err)
	}
	c, err := net.Dial("unix", filepath.Join(s.run, "greeter.sock"))
	if err != nil {
		t.Skip("another account owns the greeter here: ", err)
	}
	defer c.Close()
	line, err := bufio.NewReader(c).ReadBytes('\n')
	if err != nil {
		t.Skip("the socket only takes the greeter account: ", err)
	}
	var m stateMessage
	if err := json.Unmarshal(line, &m); err != nil || m.Type != "state" || !m.CanLeave || m.Mode != desk.Full {
		t.Fatal(string(line), err)
	}
	if _, err := c.Write([]byte("{\"type\":\"drawn\"}\n{\"type\":\"chosen\",\"user\":\"an\",\"session\":\"niri\"}\n")); err != nil {
		t.Fatal(err)
	}
	for end := time.Now().Add(3 * time.Second); ; time.Sleep(10 * time.Millisecond) {
		s.mu.Lock()
		ok := s.desk.Phase == desk.Shown && s.greeter.chosen == "niri"
		s.mu.Unlock()
		if ok {
			break
		}
		if time.Now().After(end) {
			t.Fatal("not taken")
		}
	}
	s.mu.Lock()
	s.remember("an")
	s.mu.Unlock()
	if got := s.recall(); got.User != "an" || got.Sessions["an"] != "niri" {
		t.Fatal(got)
	}
}

func TestDamagedMemoryIsIgnored(t *testing.T) {
	s := testServer(t)
	if err := os.WriteFile(s.lastFile(), []byte("{"), 0o600); err != nil {
		t.Fatal(err)
	}
	s.remember("binh")
	if got := s.recall(); got.User != "binh" {
		t.Fatal(got)
	}
}

func TestOnlyLogindIsBelieved(t *testing.T) {
	s := testServer(t)
	s.desk.Opened(desk.Login{ID: "3", User: "an", UID: 1000, VT: 7}, time.Now())
	there := func() bool { s.mu.Lock(); defer s.mu.Unlock(); _, ok := s.desk.Logins()["3"]; return ok }
	removed := func(sender string) *bus.Message {
		return &bus.Message{Sender: sender, Interface: managerIface, Member: "SessionRemoved", Sig: "so", Body: []any{"3", "/x"}}
	}
	owner := func(sender, now string) *bus.Message {
		return &bus.Message{Sender: sender, Interface: busIface, Member: "NameOwnerChanged", Sig: "sss", Body: []any{logind, "", now}}
	}
	s.signal(removed(""))
	s.signal(owner(busIface, ":1.5"))
	s.signal(owner(":1.66", ":1.66"))
	s.signal(removed(":1.66"))
	s.settle()
	if !there() {
		t.Fatal("a stranger closed a session")
	}
	s.signal(removed(":1.5"))
	s.settle()
	if there() {
		t.Fatal("logind was not heard")
	}
}

func TestOnlyAChangeOfTheFrontSessionCounts(t *testing.T) {
	change := func(changed, forgotten []any) *bus.Message {
		return &bus.Message{Body: []any{seatIface, changed, forgotten}}
	}
	pair := func(name string) []any { return []any{[]any{name, bus.Variant{Sig: "b", Value: true}}} }
	for _, m := range []*bus.Message{change(pair("ActiveSession"), nil), change(nil, []any{"ActiveSession"})} {
		if !names(m, "ActiveSession") {
			t.Error(m.Body)
		}
	}
	for _, m := range []*bus.Message{change(pair("IdleHint"), []any{"IdleHint"}), {}} {
		if names(m, "ActiveSession") {
			t.Error(m.Body)
		}
	}
}

func stopped(t *testing.T, s *server, step func(*desk.Desk) []desk.Action) {
	t.Helper()
	s.act(step)
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.greeter != nil {
		t.Fatal("the stopped screen is still listened to")
	}
}

func screen(t *testing.T, s *server) (net.Conn, chan struct{}) {
	t.Helper()
	near, far := net.Pipe()
	done := make(chan struct{})
	go func() { s.serve(&greeter{c: far}); close(done) }()
	if _, err := bufio.NewReader(near).ReadBytes('\n'); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { near.Close() })
	return near, done
}

func TestAStoppedScreenCountsOnce(t *testing.T) {
	s := testServer(t)
	s.desk.Need()
	c, done := screen(t, s)
	stopped(t, s, func(d *desk.Desk) []desk.Action { return d.TimedOut(d.Wait) })
	c.Close()
	<-done
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.desk.Fails != 1 || s.desk.Mode() != desk.Full {
		t.Fatal(s.desk.Fails, s.desk.Mode(), s.desk.Reason)
	}
}

func TestAStoppedScreenCannotSayTheNewOneIsDrawn(t *testing.T) {
	s := testServer(t)
	s.desk.Need()
	c, done := screen(t, s)
	stopped(t, s, func(d *desk.Desk) []desk.Action { return d.TimedOut(d.Wait) })
	_, _ = c.Write([]byte("{\"type\":\"drawn\"}\n"))
	<-done
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.desk.Phase != desk.Starting {
		t.Fatal(s.desk.Phase)
	}
}

func TestAScreenBeingStoppedCannotComeBack(t *testing.T) {
	s := testServer(t)
	s.desk.Need()
	stopped(t, s, func(d *desk.Desk) []desk.Action { return d.TimedOut(d.Wait) })
	near, far := net.Pipe()
	defer near.Close()
	done := make(chan struct{})
	go func() { s.serve(&greeter{c: far}); close(done) }()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("taken while the old screen is stopping")
	}
	s.released()
	screen(t, s)
}

func TestLeavingTheRescueScreenIsNotAFailure(t *testing.T) {
	s := testServer(t)
	s.desk.Phase = desk.Rescue
	c, done := screen(t, s)
	stopped(t, s, (*desk.Desk).Retry)
	c.Close()
	<-done
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.desk.Fails != 0 || s.desk.Phase != desk.Starting {
		t.Fatal(s.desk.Fails, s.desk.Phase)
	}
}

func TestAWordFromAScreenThatIsNoLongerHeardChangesNothing(t *testing.T) {
	s := testServer(t)
	s.desk.Need()
	old := &greeter{}
	s.greeter = old
	s.act(func(d *desk.Desk) []desk.Action { return d.TimedOut(d.Wait) })
	s.from(old, func(d *desk.Desk) []desk.Action { d.Drawn(); return nil })
	if s.desk.Phase != desk.Starting {
		t.Fatal(s.desk.Phase)
	}
}
