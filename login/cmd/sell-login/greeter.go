package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"io/fs"
	"log"
	"net"
	"os"
	"os/user"
	"path/filepath"
	"strconv"
	"syscall"
	"time"

	"sell-login/internal/desk"
	"sell-login/internal/people"
)

const (
	greeterAccount = "sell-greeter"
	maxLine        = 4096
	maxChoices     = 200
)

type choices struct {
	User     string            `json:"user"`
	Sessions map[string]string `json:"sessions"`
}

type greeter struct {
	c      net.Conn
	chosen string
	user   string
}

type stateMessage struct {
	Type     string           `json:"type"`
	Mode     desk.Mode        `json:"mode"`
	Host     string           `json:"host"`
	Users    []people.User    `json:"users"`
	Sessions []people.Session `json:"sessions"`
	Last     choices          `json:"last"`
	Prefer   string           `json:"prefer"`
	Ended    string           `json:"ended"`
	Reason   string           `json:"reason"`
	CanLeave bool             `json:"canLeave"`
}

func (s *server) listen() error {
	path := filepath.Join(s.run, "greeter.sock")
	if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	l, err := net.Listen("unix", path)
	if err != nil {
		return err
	}
	if err := os.Chmod(path, 0o666); err != nil {
		return err
	}
	allowed := uint32(os.Getuid())
	if u, err := user.Lookup(greeterAccount); err == nil {
		if n, err := strconv.ParseUint(u.Uid, 10, 32); err == nil {
			allowed = uint32(n)
		}
	}
	go func() {
		for {
			c, err := l.Accept()
			if err != nil {
				log.Print(err)
				time.Sleep(time.Second)
				continue
			}
			if uid, err := peer(c); err != nil || uid != allowed {
				c.Close()
				continue
			}
			go s.serve(&greeter{c: c})
		}
	}()
	return nil
}

func peer(c net.Conn) (uint32, error) {
	raw, err := c.(*net.UnixConn).SyscallConn()
	if err != nil {
		return 0, err
	}
	var cred *syscall.Ucred
	var failed error
	if err := raw.Control(func(fd uintptr) {
		cred, failed = syscall.GetsockoptUcred(int(fd), syscall.SOL_SOCKET, syscall.SO_PEERCRED)
	}); err != nil {
		return 0, err
	}
	if failed != nil {
		return 0, failed
	}
	return cred.Uid, nil
}

func (s *server) listening(g *greeter) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.greeter == g
}

func (s *server) from(g *greeter, step func(*desk.Desk) []desk.Action) {
	s.act(func(d *desk.Desk) []desk.Action {
		if s.greeter != g {
			return nil
		}
		return step(d)
	})
}

func (s *server) serve(g *greeter) {
	s.mu.Lock()
	if s.stopping > 0 {
		s.mu.Unlock()
		g.c.Close()
		return
	}
	old := s.greeter
	s.greeter = g
	s.mu.Unlock()
	if old != nil {
		old.c.Close()
	}
	s.tellState()
	in := bufio.NewScanner(g.c)
	in.Buffer(make([]byte, maxLine), maxLine)
	for in.Scan() && s.listening(g) {
		var m struct{ Type, User, Session, Reason string }
		if json.Unmarshal(in.Bytes(), &m) != nil {
			break
		}
		switch m.Type {
		case "drawn":
			s.from(g, func(d *desk.Desk) []desk.Action { d.Drawn(); return nil })
		case "answered":
			s.from(g, func(d *desk.Desk) []desk.Action { d.Answered(); return nil })
		case "retry":
			s.from(g, (*desk.Desk).Retry)
		case "chosen":
			s.mu.Lock()
			g.user, g.chosen = m.User, m.Session
			s.mu.Unlock()
		case "broken":
			s.gone(g, "the sign-in screen gave up: "+strconv.QuoteToASCII(m.Reason))
		}
	}
	g.c.Close()
	s.gone(g, "the sign-in screen stopped")
}

func (s *server) gone(g *greeter, why string) {
	s.mu.Lock()
	mine := s.greeter == g
	if mine {
		s.greeter = nil
	}
	s.mu.Unlock()
	if mine {
		s.act(func(d *desk.Desk) []desk.Action { return d.Broken(why) })
	}
}

func (s *server) tellState() {
	last := s.recall()
	host, _ := os.Hostname()
	m := stateMessage{Type: "state", Host: host, Users: s.people.Users(), Sessions: s.people.List(), Last: last}
	s.mu.Lock()
	g := s.greeter
	in := map[string]bool{}
	for _, l := range s.desk.Logins() {
		in[l.User] = true
	}
	m.Mode, m.Prefer, m.Ended, m.Reason, m.CanLeave = s.desk.Mode(), s.prefer, s.desk.Ended, s.desk.Reason, len(in) > 0
	s.mu.Unlock()
	if g == nil {
		return
	}
	for i := range m.Users {
		m.Users[i].In = in[m.Users[i].Name]
	}
	b, err := json.Marshal(m)
	if err != nil {
		log.Print(err)
		return
	}
	_ = g.c.SetWriteDeadline(time.Now().Add(5 * time.Second))
	_, _ = g.c.Write(append(b, '\n'))
}

func (s *server) lastFile() string { return filepath.Join(s.state, "last.json") }

func (s *server) recall() choices {
	c := choices{}
	if b, err := os.ReadFile(s.lastFile()); err == nil {
		_ = json.Unmarshal(b, &c)
	}
	if c.Sessions == nil {
		c.Sessions = map[string]string{}
	}
	return c
}

func (s *server) remember(name string) {
	c := s.recall()
	session := ""
	if g := s.greeter; g != nil && g.user == name {
		session = g.chosen
	}
	if c.User == name && (session == "" || c.Sessions[name] == session) {
		return
	}
	c.User = name
	if session != "" && (len(c.Sessions) < maxChoices || c.Sessions[name] != "") {
		c.Sessions[name] = session
	}
	b, err := json.Marshal(c)
	if err == nil {
		tmp := s.lastFile() + ".new"
		if err = os.WriteFile(tmp, b, 0o600); err == nil {
			err = os.Rename(tmp, s.lastFile())
		}
	}
	if err != nil {
		log.Print(err)
	}
}
