package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"net"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"sell-login/internal/bus"
	"sell-login/internal/face"
	"sell-login/internal/kms"
	"sell-login/internal/people"
	"sell-login/internal/rescue"
)

const (
	helperSocket  = "/run/sell-login-pam.sock"
	serviceSocket = "/run/sell-login/greeter.sock"
	reasonFile    = "/run/sell-login/reason"
	languageFile  = "/var/lib/sell-login-look/basic.json"
	systemBus     = "/run/dbus/system_bus_socket"
	maxLine       = 64 << 10

	kdSetMode   = 0x4b3a
	kdGetLed    = 0x4b64
	kdGraphics  = 1
	kdText      = 0
	kCapsLock   = 4
	vtSetMode   = 0x5602
	vtRelDisp   = 0x5605
	vtWait      = 0x5607
	ourVT       = 1
	vtProcess   = 1
	vtAckAcq    = 2
	flushAndSet = syscall.TCSETS + 2
)

type vtMode struct {
	mode, waitv           byte
	relsig, acqsig, frsig int16
}

type state struct {
	Users    []people.User    `json:"users"`
	Sessions []people.Session `json:"sessions"`
	Last     struct {
		User     string            `json:"user"`
		Sessions map[string]string `json:"sessions"`
	} `json:"last"`
	Reason string `json:"reason"`
}

func control(fd, request, value uintptr) error {
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, fd, request, value); e != 0 {
		return e
	}
	return nil
}

func language() string {
	var c struct {
		Appearance struct{ Language string }
	}
	if b, err := os.ReadFile(languageFile); err == nil && json.Unmarshal(b, &c) == nil && c.Appearance.Language != "" {
		return c.Appearance.Language
	}
	return "vi"
}

func askService() (net.Conn, state, bool) {
	var s state
	c, err := net.DialTimeout("unix", serviceSocket, 2*time.Second)
	if err != nil {
		return nil, s, false
	}
	_ = c.SetReadDeadline(time.Now().Add(3 * time.Second))
	line, err := bufio.NewReaderSize(c, maxLine).ReadSlice('\n')
	if err != nil || json.Unmarshal(line, &s) != nil {
		c.Close()
		return nil, state{}, false
	}
	_ = c.SetReadDeadline(time.Time{})
	return c, s, true
}

func usualSession(list []people.Session) string {
	first := rescue.SafeSession
	for _, s := range list {
		if s.ID == "niri" {
			return s.ID
		}
		if first == rescue.SafeSession {
			first = s.ID
		}
	}
	return first
}

func power(method string) error {
	c, err := bus.Dial(systemBus, nil, nil)
	if err != nil {
		return err
	}
	defer c.Close()
	_, err = c.Call("org.freedesktop.login1", "/org/freedesktop/login1", "org.freedesktop.login1.Manager", method, "b", false)
	return err
}

type talk struct {
	c     net.Conn
	lines chan string
}

func call(user, session string) (*talk, error) {
	c, err := net.DialTimeout("unix", helperSocket, 5*time.Second)
	if err != nil {
		return nil, err
	}
	if _, err := fmt.Fprintf(c, "%s\n%s\n", user, session); err != nil {
		c.Close()
		return nil, err
	}
	t := &talk{c, make(chan string)}
	go func() {
		in := bufio.NewScanner(c)
		in.Buffer(make([]byte, 4096), maxLine)
		for in.Scan() {
			t.lines <- strings.ToValidUTF8(in.Text(), "?")
		}
		close(t.lines)
	}()
	return t, nil
}

func (t *talk) end() {
	t.c.Close()
	go func() {
		for range t.lines {
		}
	}()
}

type desk struct {
	tty     uintptr
	screens *kms.Screens
	ui      *rescue.Screen
	service net.Conn
	talk    *talk
	visible bool
}

func (d *desk) draw() {
	if !d.visible {
		return
	}
	for _, o := range d.screens.Outputs {
		d.ui.Draw(&o.Canvas)
		if err := o.Present(); err != nil {
			fmt.Fprintln(os.Stderr, "present:", err)
		}
	}
}

func (d *desk) lines() chan string {
	if d.talk == nil {
		return nil
	}
	return d.talk.lines
}

func (d *desk) do(what rescue.Do) {
	if what.Open {
		t, err := call(what.User, what.Session)
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			d.ui.Lost()
			return
		}
		d.talk = t
	}
	for _, l := range what.Send {
		if d.talk != nil {
			_, _ = d.talk.c.Write(l)
		}
		clear(l)
	}
	if what.Close && d.talk != nil {
		d.talk.end()
		d.talk = nil
	}
	if what.Retry && d.service != nil {
		_, _ = d.service.Write([]byte("{\"type\":\"retry\"}\n"))
	}
	if what.Power != "" {
		if err := power(what.Power); err != nil {
			fmt.Fprintln(os.Stderr, err)
			d.ui.Say(err.Error())
		}
	}
}

func (d *desk) caps() bool {
	var leds byte
	return kms.Ioctl(d.tty, kdGetLed, unsafe.Pointer(&leds)) == nil && leds&kCapsLock != 0
}

func (d *desk) loop(signals chan os.Signal, keys chan []byte) error {
	var left []byte
	d.draw()
	for {
		select {
		case g := <-signals:
			switch g {
			case syscall.SIGUSR1:
				d.visible = false
				d.screens.Drop()
				_ = control(d.tty, vtRelDisp, 1)
			case syscall.SIGUSR2:
				_ = control(d.tty, vtRelDisp, vtAckAcq)
				d.screens.Take()
				d.visible, d.ui.Gone = true, false
				d.draw()
			default:
				return nil
			}
		case b, ok := <-keys:
			if !ok {
				return fmt.Errorf("the keyboard closed")
			}
			var events []rescue.Event
			events, left = rescue.Parse(append(left, b...))
			clear(b)
			for _, e := range events {
				d.do(d.ui.Press(e))
			}
			d.ui.Caps = d.caps()
			d.draw()
		case l, ok := <-d.lines():
			if ok {
				d.do(d.ui.Heard(l))
			} else {
				d.talk = nil
				d.ui.Lost()
			}
			d.draw()
		}
	}
}

func readKeys() chan []byte {
	keys := make(chan []byte)
	go func() {
		defer close(keys)
		for {
			b := make([]byte, 256)
			n, err := os.Stdin.Read(b)
			if err != nil || n == 0 {
				return
			}
			keys <- b[:n]
		}
	}()
	return keys
}

func run() error {
	tty := os.Stdin.Fd()
	var old syscall.Termios
	if err := kms.Ioctl(tty, syscall.TCGETS, unsafe.Pointer(&old)); err != nil {
		return fmt.Errorf("stdin is not a terminal: %w", err)
	}
	raw := old
	raw.Lflag &^= syscall.ECHO | syscall.ICANON | syscall.ISIG | syscall.IEXTEN
	raw.Iflag &^= syscall.ICRNL | syscall.IXON
	if err := kms.Ioctl(tty, flushAndSet, unsafe.Pointer(&raw)); err != nil {
		return err
	}

	for control(tty, vtWait, ourVT) == syscall.EINTR {
	}
	letters, err := face.Load()
	if err != nil {
		return err
	}
	screens, err := kms.Open()
	if err != nil {
		return err
	}
	signals := make(chan os.Signal, 8)
	signal.Notify(signals, syscall.SIGUSR1, syscall.SIGUSR2, syscall.SIGTERM, syscall.SIGINT, syscall.SIGHUP)
	vt := vtMode{mode: vtProcess, relsig: int16(syscall.SIGUSR1), acqsig: int16(syscall.SIGUSR2)}
	if err := kms.Ioctl(tty, vtSetMode, unsafe.Pointer(&vt)); err != nil {
		return fmt.Errorf("vt mode: %w", err)
	}
	defer func() {
		_ = control(tty, kdSetMode, kdText)
		_ = kms.Ioctl(tty, vtSetMode, unsafe.Pointer(&vtMode{}))
	}()
	if err := control(tty, kdSetMode, kdGraphics); err != nil {
		return fmt.Errorf("graphics mode: %w", err)
	}

	service, s, alive := askService()
	if !alive {
		s.Users, s.Sessions = people.System.Users(), people.System.List()
	}
	if s.Reason == "" {
		if b, err := os.ReadFile(reasonFile); err == nil {
			s.Reason = strings.TrimSpace(string(b))
		}
	}
	var list []rescue.Person
	for _, u := range s.Users {
		list = append(list, rescue.Person{Name: u.Name, Full: u.Full})
	}
	ui := rescue.New(letters, language(), list, s.Last.User, s.Last.Sessions, usualSession(s.Sessions))
	ui.Reason, ui.CanRetry = s.Reason, alive
	d := &desk{tty: tty, screens: screens, ui: ui, service: service, visible: true}
	ui.Caps = d.caps()
	return d.loop(signals, readKeys())
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "sell-login-rescue:", err)
		os.Exit(1)
	}
}
