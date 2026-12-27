package main

import (
	"sort"

	"sell-login/internal/bus"
)

const (
	managerName = "org.freedesktop.DisplayManager"
	managerPath = "/org/freedesktop/DisplayManager"
	seatPath    = managerPath + "/Seat0"
	seatName    = managerName + ".Seat"
	sessionName = managerName + ".Session"
	propsName   = "org.freedesktop.DBus.Properties"
	introName   = "org.freedesktop.DBus.Introspectable"
)

const introHead = `<!DOCTYPE node PUBLIC "-//freedesktop//DTD D-BUS Object Introspection 1.0//EN" "http://www.freedesktop.org/standards/dbus/1.0/introspect.dtd">
<node>
 <interface name="org.freedesktop.DBus.Introspectable"><method name="Introspect"><arg type="s" direction="out"/></method></interface>
 <interface name="org.freedesktop.DBus.Properties">
  <method name="Get"><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="v" direction="out"/></method>
  <method name="GetAll"><arg type="s" direction="in"/><arg type="a{sv}" direction="out"/></method>
 </interface>
`

const introManager = introHead + ` <interface name="org.freedesktop.DisplayManager">
  <property name="Seats" type="ao" access="read"/><property name="Sessions" type="ao" access="read"/>
 </interface>
 <node name="Seat0"/>
</node>`

const introSeat = introHead + ` <interface name="org.freedesktop.DisplayManager.Seat">
  <method name="SwitchToGreeter"/><method name="Lock"/>
  <method name="SwitchToGuest"><arg type="s" direction="in"/></method>
  <method name="SwitchToUser"><arg type="s" direction="in"/><arg type="s" direction="in"/></method>
  <property name="CanSwitch" type="b" access="read"/><property name="HasGuestAccount" type="b" access="read"/>
  <property name="Sessions" type="ao" access="read"/>
 </interface>
</node>`

const introSession = introHead + ` <interface name="org.freedesktop.DisplayManager.Session">
  <method name="Lock"/><property name="Seat" type="o" access="read"/><property name="UserName" type="s" access="read"/>
 </interface>
</node>`

var (
	errMethod   = &bus.Error{Name: "org.freedesktop.DBus.Error.UnknownMethod", Text: "no such method"}
	errProperty = &bus.Error{Name: "org.freedesktop.DBus.Error.UnknownProperty", Text: "no such property"}
	errArgs     = &bus.Error{Name: "org.freedesktop.DBus.Error.InvalidArgs", Text: "wrong arguments"}
	errGuest    = &bus.Error{Name: "org.freedesktop.DBus.Error.NotSupported", Text: "there is no guest account"}
)

func (s *server) objects() ([]string, map[string]string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	list, users := []string{}, map[string]string{}
	for id, l := range s.desk.Logins() {
		list = append(list, sessionObject(id))
		users[sessionObject(id)] = l.User
	}
	sort.Strings(list)
	return list, users
}

func (s *server) describe(path string) (string, string, map[string]bus.Variant) {
	list, users := s.objects()
	switch path {
	case managerPath:
		return introManager, managerName, map[string]bus.Variant{"Seats": {Sig: "ao", Value: []string{seatPath}}, "Sessions": {Sig: "ao", Value: list}}
	case seatPath:
		return introSeat, seatName, map[string]bus.Variant{"CanSwitch": {Sig: "b", Value: true}, "HasGuestAccount": {Sig: "b", Value: false}, "Sessions": {Sig: "ao", Value: list}}
	}
	if user, ok := users[path]; ok {
		return introSession, sessionName, map[string]bus.Variant{"Seat": {Sig: "o", Value: seatPath}, "UserName": {Sig: "s", Value: user}}
	}
	return "", "", nil
}

func (s *server) call(m *bus.Message) (string, []any, error) {
	xml, iface, props := s.describe(m.Path)
	if xml == "" {
		return "", nil, &bus.Error{Name: "org.freedesktop.DBus.Error.UnknownObject", Text: "no such object"}
	}
	switch m.Interface {
	case introName:
		if m.Member == "Introspect" {
			return "s", []any{xml}, nil
		}
	case propsName:
		return property(m, iface, props)
	case seatName, sessionName, "":
		if m.Interface != "" && m.Interface != iface {
			return "", nil, errMethod
		}
		switch {
		case (m.Member == "SwitchToGreeter" && iface == seatName || m.Member == "Lock") && m.Sig == "":
			return "", nil, s.switchUser(m.Sender, "")
		case m.Member == "SwitchToUser" && iface == seatName && m.Sig == "ss":
			return "", nil, s.switchUser(m.Sender, m.Body[0].(string))
		case m.Member == "SwitchToGuest" && iface == seatName:
			return "", nil, errGuest
		}
	}
	return "", nil, errMethod
}

func property(m *bus.Message, iface string, props map[string]bus.Variant) (string, []any, error) {
	switch {
	case m.Member == "Get" && m.Sig == "ss":
		if v, ok := props[m.Body[1].(string)]; ok && m.Body[0] == iface {
			return "v", []any{v}, nil
		}
		return "", nil, errProperty
	case m.Member == "GetAll" && m.Sig == "s":
		if m.Body[0] != iface {
			props = map[string]bus.Variant{}
		}
		return "a{sv}", []any{props}, nil
	case m.Member == "Set":
		return "", nil, &bus.Error{Name: "org.freedesktop.DBus.Error.PropertyReadOnly", Text: "read only"}
	}
	return "", nil, errArgs
}
