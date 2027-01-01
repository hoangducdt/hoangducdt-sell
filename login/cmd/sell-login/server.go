package main

import (
	"errors"
	"fmt"
	"log"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"sell-login/internal/bus"
	"sell-login/internal/desk"
	"sell-login/internal/people"
)

const (
	logind       = "org.freedesktop.login1"
	logindPath   = "/org/freedesktop/login1"
	seatIface    = "org.freedesktop.login1.Seat"
	sessionIface = "org.freedesktop.login1.Session"
	managerIface = "org.freedesktop.login1.Manager"
	systemd      = "org.freedesktop.systemd1"
	systemdPath  = "/org/freedesktop/systemd1"
	busIface     = "org.freedesktop.DBus"
	unitManager  = "org.freedesktop.systemd1.Manager"
	unitIface    = "org.freedesktop.systemd1.Unit"
	greeterUnit  = "sell-greeter.service"
	rescueUnit   = "sell-login-rescue.service"
	lockWait     = 3 * time.Second
	stopWait     = 7 * time.Second
	closing      = "closing"
	exitNoScreen = 75
)

type server struct {
	run, state string
	bus        *bus.Conn
	people     people.Files
	mu         sync.Mutex
	desk       *desk.Desk
	units      sync.Mutex
	greeter    *greeter
	stopping   int
	prefer     string
	seat       string
	logind     string
	events     chan func()
	perform    func(actions []desk.Action, wait int, mode desk.Mode, reason string)
}

func newServer(run, state string) *server {
	s := &server{run: run, state: state, people: people.System, desk: desk.New(), events: make(chan func(), 4096)}
	go func() {
		for f := range s.events {
			f()
		}
	}()
	s.perform = s.runUnits
	return s
}

func text(v any, err error) string {
	s, _ := v.(string)
	if err != nil {
		return ""
	}
	return s
}

func (s *server) property(path, iface, name string) any {
	v, err := s.bus.Property(logind, path, iface, name)
	if err != nil {
		return nil
	}
	return v
}

func pathOf(v any) string {
	if pair, ok := v.([]any); ok && len(pair) == 2 {
		p, _ := pair[1].(string)
		return p
	}
	return ""
}

func (s *server) login(path string) (desk.Login, bool) {
	get := func(name string) any { return s.property(path, sessionIface, name) }
	id, _ := get("Id").(string)
	kind, _ := get("Type").(string)
	class, _ := get("Class").(string)
	vt, _ := get("VTNr").(uint32)
	state, _ := get("State").(string)
	user, _ := get("User").([]any)
	if id == "" || state == closing || class != "user" || kind != "wayland" && kind != "x11" || vt == 0 || pathOf(get("Seat")) != s.seat || len(user) != 2 {
		return desk.Login{}, false
	}
	uid, _ := user[0].(uint32)
	name, _ := get("Name").(string)
	return desk.Login{ID: id, User: name, UID: uid, VT: vt}, true
}

func (s *server) open() error {
	r, err := s.bus.Call(logind, logindPath, managerIface, "GetSeat", "s", "seat0")
	if err != nil {
		return err
	}
	s.seat, _ = r[0].(string)
	if err := s.bus.Watch("type='signal',sender='" + busIface + "',interface='" + busIface + "',member='NameOwnerChanged',arg0='" + logind + "'"); err != nil {
		return err
	}
	owner, err := s.bus.Call(busIface, "/org/freedesktop/DBus", busIface, "GetNameOwner", "s", logind)
	if err != nil {
		return err
	}
	s.mu.Lock()
	s.logind, _ = owner[0].(string)
	s.mu.Unlock()
	for _, rule := range []string{
		"type='signal',sender='" + logind + "',interface='" + managerIface + "'",
		"type='signal',sender='" + logind + "',interface='org.freedesktop.DBus.Properties',path='" + s.seat + "'",
	} {
		if err := s.bus.Watch(rule); err != nil {
			return err
		}
	}
	if err := s.listen(); err != nil {
		return err
	}
	list, err := s.bus.Call(logind, logindPath, managerIface, "ListSessions", "")
	if err != nil {
		return err
	}
	for _, x := range list[0].([]any) {
		if row, ok := x.([]any); ok && len(row) == 5 {
			if l, ok := s.login(row[4].(string)); ok {
				s.mu.Lock()
				s.desk.Opened(l, time.Now().Add(-desk.ShortSession))
				s.mu.Unlock()
			}
		}
	}
	if err := s.bus.Own(managerName); err != nil {
		return err
	}
	s.act(func(d *desk.Desk) []desk.Action { return d.Resume(activeVT()) })
	return nil
}

func (s *server) front() string {
	v, _ := s.property(s.seat, seatIface, "ActiveSession").([]any)
	if len(v) != 2 {
		return ""
	}
	id, _ := v[0].(string)
	return id
}

func activeVT() uint32 {
	b, _ := os.ReadFile("/sys/class/tty/tty0/active")
	n, _ := strconv.ParseUint(strings.TrimPrefix(strings.TrimSpace(string(b)), "tty"), 10, 32)
	return uint32(n)
}

func (s *server) later(f func()) {
	select {
	case s.events <- f:
	default:
		log.Fatal("too many events are waiting")
	}
}

func (s *server) settle() {
	done := make(chan struct{})
	s.later(func() { close(done) })
	<-done
}

func (s *server) signal(m *bus.Message) {
	if m.Sender == busIface && m.Member == "NameOwnerChanged" && m.Sig == "sss" && m.Body[0] == logind {
		owner, _ := m.Body[2].(string)
		s.mu.Lock()
		s.logind = owner
		s.mu.Unlock()
		return
	}
	s.mu.Lock()
	known := s.logind != "" && m.Sender == s.logind
	s.mu.Unlock()
	if !known {
		return
	}
	switch {
	case m.Member == "SessionNew" && m.Sig == "so":
		path := m.Body[1].(string)
		s.later(func() {
			if l, ok := s.login(path); ok {
				s.act(func(d *desk.Desk) []desk.Action { d.Opened(l, time.Now()); return nil })
				s.checkFront()
			}
		})
	case m.Member == "SessionRemoved" && m.Sig == "so":
		id, vt := m.Body[0].(string), activeVT()
		s.later(func() {
			s.act(func(d *desk.Desk) []desk.Action { return d.Closed(id, vt, time.Now()) })
			s.tellState()
		})
	case m.Member == "PropertiesChanged" && m.Path == s.seat && names(m, "ActiveSession"):
		s.later(s.checkFront)
	}
}

func names(m *bus.Message, property string) bool {
	if len(m.Body) != 3 {
		return false
	}
	changed, _ := m.Body[1].([]any)
	for _, x := range changed {
		if pair, ok := x.([]any); ok && len(pair) == 2 && pair[0] == property {
			return true
		}
	}
	forgotten, _ := m.Body[2].([]any)
	return slices.Contains(forgotten, any(property))
}

func (s *server) ended(id string) bool {
	r, err := s.bus.Call(logind, logindPath, managerIface, "GetSession", "s", id)
	var named *bus.Error
	if errors.As(err, &named) {
		return named.Name == "org.freedesktop.login1.NoSuchSession"
	}
	if err != nil {
		return false
	}
	path, _ := r[0].(string)
	return s.property(path, sessionIface, "State") == closing
}

func (s *server) forgetEnded() {
	s.mu.Lock()
	ids := slices.Collect(maps.Keys(s.desk.Logins()))
	s.mu.Unlock()
	for _, id := range ids {
		if s.ended(id) {
			s.act(func(d *desk.Desk) []desk.Action { return d.Closed(id, desk.SignInVT, time.Now()) })
		}
	}
}

func (s *server) checkFront() {
	id := s.front()
	if id == "" && activeVT() == desk.SignInVT {
		s.forgetEnded()
		s.act((*desk.Desk).Need)
		s.tellState()
		return
	}
	s.act(func(d *desk.Desk) []desk.Action {
		if l, ok := d.Logins()[id]; ok {
			s.remember(l.User)
			s.prefer = ""
		}
		return d.Front(id)
	})
}

func (s *server) released() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.stopping--
	s.greeter = nil
}

func (s *server) act(step func(*desk.Desk) []desk.Action) {
	s.mu.Lock()
	actions := step(s.desk)
	for _, a := range actions {
		if a == desk.StopGreeter || a == desk.StopRescue {
			s.stopping++
			s.greeter = nil
		}
	}
	wait, mode, reason := s.desk.Wait, s.desk.Mode(), s.desk.Reason
	s.mu.Unlock()
	if len(actions) > 0 {
		go s.perform(actions, wait, mode, reason)
	}
}

func (s *server) current(wait int) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.desk.Wait == wait
}

func (s *server) runUnits(actions []desk.Action, wait int, mode desk.Mode, reason string) {
	s.units.Lock()
	defer s.units.Unlock()
	for _, a := range actions {
		switch a {
		case desk.StopGreeter:
			if reason != "" {
				log.Print("sign-in screen: ", reason)
			}
			s.stopUnit(greeterUnit)
			s.released()
		case desk.StopRescue:
			s.stopUnit(rescueUnit)
			s.released()
		case desk.StartGreeter:
			if !s.current(wait) {
				return
			}
			if err := os.WriteFile(filepath.Join(s.run, "mode"), []byte(string(mode)+"\n"), 0o644); err != nil {
				log.Print(err)
			}
			_ = s.startUnit(greeterUnit)
		case desk.StartRescue:
			if !s.current(wait) {
				return
			}
			if err := os.WriteFile(filepath.Join(s.run, "reason"), []byte(reason+"\n"), 0o644); err != nil {
				log.Print(err)
			}
			if s.startUnit(rescueUnit) != nil {
				log.Print("no screen can be started from here")
				os.Exit(exitNoScreen)
			}
		case desk.WaitForDrawing:
			go s.watchDrawing(wait)
		case desk.WaitForRescue:
			time.AfterFunc(desk.RescueRetry, func() {
				if s.unitState(rescueUnit) != "active" {
					s.act(func(d *desk.Desk) []desk.Action { return d.RescueFailed(wait) })
				}
			})
		}
	}
}

func (s *server) watchDrawing(wait int) {
	for end := time.Now().Add(desk.DrawLimit); time.Now().Before(end); time.Sleep(500 * time.Millisecond) {
		s.mu.Lock()
		done := s.desk.Wait != wait || s.desk.Phase != desk.Starting
		s.mu.Unlock()
		if done {
			return
		}
		if state := s.unitState(greeterUnit); state == "failed" || state == "inactive" {
			s.act(func(d *desk.Desk) []desk.Action {
				if d.Wait != wait {
					return nil
				}
				return d.Broken("the sign-in screen stopped before drawing")
			})
			return
		}
	}
	s.act(func(d *desk.Desk) []desk.Action { return d.TimedOut(wait) })
}

func (s *server) unitState(name string) string {
	r, err := s.bus.Call(systemd, systemdPath, unitManager, "LoadUnit", "s", name)
	if err != nil {
		return ""
	}
	path, _ := r[0].(string)
	if job, err := s.bus.Property(systemd, path, unitIface, "Job"); err == nil {
		if pair, ok := job.([]any); ok && len(pair) == 2 && pair[0] != uint32(0) {
			return "queued"
		}
	}
	return text(s.bus.Property(systemd, path, unitIface, "ActiveState"))
}

func (s *server) startUnit(name string) error {
	_, err := s.bus.Call(systemd, systemdPath, unitManager, "StartUnit", "ss", name, "replace")
	if err != nil {
		log.Printf("start %s: %v", name, err)
	}
	return err
}

func (s *server) stopUnit(name string) {
	if _, err := s.bus.Call(systemd, systemdPath, unitManager, "StopUnit", "ss", name, "replace"); err != nil {
		log.Printf("stop %s: %v", name, err)
	}
	for end := time.Now().Add(stopWait); time.Now().Before(end); time.Sleep(50 * time.Millisecond) {
		if state := s.unitState(name); state == "inactive" || state == "failed" || state == "" {
			return
		}
	}
	log.Printf("%s is still stopping", name)
}

var errNotLocked = &bus.Error{Name: "org.freedesktop.DBus.Error.AccessDenied", Text: "only the locked session in front may switch the user"}

func (s *server) mayswitch(sender string) error {
	uid, err := s.bus.CallerUID(sender)
	if err != nil {
		return err
	}
	for end := time.Now().Add(lockWait); ; time.Sleep(50 * time.Millisecond) {
		id := s.front()
		s.mu.Lock()
		l, ok := s.desk.Logins()[id]
		s.mu.Unlock()
		if !ok || l.UID != uid {
			return errNotLocked
		}
		r, err := s.bus.Call(logind, logindPath, managerIface, "GetSession", "s", id)
		if err != nil {
			return err
		}
		if locked, _ := s.property(r[0].(string), sessionIface, "LockedHint").(bool); locked {
			return nil
		}
		if time.Now().After(end) {
			return errNotLocked
		}
	}
}

func (s *server) switchUser(sender, user string) error {
	if err := s.mayswitch(sender); err != nil {
		return err
	}
	if len(user) > 128 {
		return errors.New("user name too long")
	}
	s.mu.Lock()
	s.prefer = user
	s.mu.Unlock()
	s.act(func(d *desk.Desk) []desk.Action { return d.Need() })
	return nil
}

func sessionObject(id string) string { return fmt.Sprintf("%s/Session%s", managerPath, id) }
