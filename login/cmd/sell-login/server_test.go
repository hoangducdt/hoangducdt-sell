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
