package bus

import (
	"bufio"
	"encoding/hex"
	"errors"
	"fmt"
	"net"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	SystemSocket = "/run/dbus/system_bus_socket"
	busName      = "org.freedesktop.DBus"
	busPath      = "/org/freedesktop/DBus"
	noReply      = 1
	callTimeout  = 10 * time.Second
	maxCalls     = 32
	properties   = "org.freedesktop.DBus.Properties"
)

type Error struct{ Name, Text string }

func (e *Error) Error() string { return e.Name + ": " + e.Text }

type Handler func(*Message) (sig string, body []any, err error)

type Conn struct {
	c        net.Conn
	write    sync.Mutex
	mu       sync.Mutex
	serial   uint32
	waiting  map[uint32]chan *Message
	failed   error
	onCall   Handler
	busy     chan struct{}
	onSignal func(*Message)
	Done     chan struct{}
}

func Dial(socket string, onCall Handler, onSignal func(*Message)) (*Conn, error) {
	c, err := net.Dial("unix", socket)
	if err != nil {
		return nil, err
	}
	in := bufio.NewReader(c)
	if err := authenticate(c, in); err != nil {
		c.Close()
		return nil, err
	}
	conn := &Conn{c: c, waiting: map[uint32]chan *Message{}, onCall: onCall, onSignal: onSignal, busy: make(chan struct{}, maxCalls), Done: make(chan struct{})}
	go conn.read(in)
	if _, err := conn.Call(busName, busPath, busName, "Hello", ""); err != nil {
		c.Close()
		return nil, err
	}
	return conn, nil
}

func authenticate(c net.Conn, in *bufio.Reader) error {
	c.SetDeadline(time.Now().Add(callTimeout))
	defer c.SetDeadline(time.Time{})
	fmt.Fprintf(c, "\x00AUTH EXTERNAL %s\r\n", hex.EncodeToString([]byte(strconv.Itoa(os.Getuid()))))
	line, err := in.ReadString('\n')
	if err != nil {
		return err
	}
	if !strings.HasPrefix(line, "OK ") {
		return fmt.Errorf("dbus: refused: %s", strings.TrimSpace(line))
	}
	_, err = fmt.Fprint(c, "BEGIN\r\n")
	return err
}

func (c *Conn) read(in *bufio.Reader) {
	for {
		m, err := readMessage(in)
		if err != nil {
			c.fail(err)
			return
		}
		switch m.kind {
		case kindReturn, kindError:
			c.mu.Lock()
			w := c.waiting[m.reply]
			delete(c.waiting, m.reply)
			c.mu.Unlock()
			if w != nil {
				w <- m
			}
		case kindSignal:
			if c.onSignal != nil && !m.unread {
				c.onSignal(m)
			}
		case kindCall:
			select {
			case c.busy <- struct{}{}:
				go func() {
					c.answer(m)
					<-c.busy
				}()
			default:
				c.refuse(m, &Error{"org.freedesktop.DBus.Error.LimitsExceeded", "too many calls at once"})
			}
		}
	}
}

func (c *Conn) fail(err error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.failed != nil {
		return
	}
	c.failed = err
	for _, w := range c.waiting {
		close(w)
	}
	c.waiting = nil
	c.c.Close()
	close(c.Done)
}

func (c *Conn) answer(m *Message) {
	var sig string
	var body []any
	err := error(&Error{"org.freedesktop.DBus.Error.UnknownMethod", "no such method"})
	if m.unread {
		err = &Error{"org.freedesktop.DBus.Error.InvalidArgs", "the arguments cannot be read"}
	} else if c.onCall != nil {
		sig, body, err = c.onCall(m)
	}
	if err != nil {
		c.refuse(m, err)
	} else if m.flags&noReply == 0 {
		_ = c.send(&Message{kind: kindReturn, flags: noReply, reply: m.serial, Destination: m.Sender, Sig: sig, Body: body}, nil)
	}
}

func (c *Conn) refuse(m *Message, err error) {
	if m.flags&noReply != 0 {
		return
	}
	var named *Error
	if !errors.As(err, &named) {
		named = &Error{"org.freedesktop.DBus.Error.Failed", err.Error()}
	}
	_ = c.send(&Message{kind: kindError, flags: noReply, reply: m.serial, Destination: m.Sender, ErrorName: named.Name, Sig: "s", Body: []any{named.Text}}, nil)
}

func (c *Conn) send(m *Message, wait chan *Message) error {
	c.mu.Lock()
	if c.failed != nil {
		c.mu.Unlock()
		return c.failed
	}
	c.serial++
	m.serial = c.serial
	if wait != nil {
		c.waiting[m.serial] = wait
	}
	c.mu.Unlock()
	b, err := m.encode()
	if err == nil {
		c.write.Lock()
		_, err = c.c.Write(b)
		c.write.Unlock()
	}
	return err
}

func (c *Conn) Call(dest, path, iface, member, sig string, args ...any) ([]any, error) {
	wait := make(chan *Message, 1)
	m := &Message{kind: kindCall, Destination: dest, Path: path, Interface: iface, Member: member, Sig: sig, Body: args}
	forget := func() {
		c.mu.Lock()
		delete(c.waiting, m.serial)
		c.mu.Unlock()
	}
	if err := c.send(m, wait); err != nil {
		forget()
		return nil, err
	}
	timer := time.NewTimer(callTimeout)
	defer timer.Stop()
	select {
	case r, ok := <-wait:
		if !ok {
			return nil, errors.New("dbus: the connection closed")
		}
		if r.kind == kindError {
			text := ""
			if len(r.Body) > 0 {
				text, _ = r.Body[0].(string)
			}
			return nil, &Error{r.ErrorName, text}
		}
		if r.unread {
			return nil, errWire
		}
		return r.Body, nil
	case <-timer.C:
		forget()
		return nil, fmt.Errorf("dbus: %s.%s took too long", iface, member)
	}
}

func (c *Conn) Property(dest, path, iface, name string) (any, error) {
	r, err := c.Call(dest, path, properties, "Get", "ss", iface, name)
	if err != nil {
		return nil, err
	}
	if len(r) == 1 {
		if v, ok := r[0].(Variant); ok {
			return v.Value, nil
		}
	}
	return nil, errWire
}

func (c *Conn) Watch(rule string) error {
	_, err := c.Call(busName, busPath, busName, "AddMatch", "s", rule)
	return err
}

func (c *Conn) Own(name string) error {
	const replaceNothingDoNotQueue = uint32(4)
	r, err := c.Call(busName, busPath, busName, "RequestName", "su", name, replaceNothingDoNotQueue)
	if err != nil {
		return err
	}
	if n, ok := r[0].(uint32); !ok || n != 1 && n != 4 {
		return fmt.Errorf("dbus: %s already has an owner", name)
	}
	return nil
}

func (c *Conn) CallerUID(sender string) (uint32, error) {
	r, err := c.Call(busName, busPath, busName, "GetConnectionUnixUser", "s", sender)
	if err != nil {
		return 0, err
	}
	if len(r) == 1 {
		if uid, ok := r[0].(uint32); ok {
			return uid, nil
		}
	}
	return 0, errWire
}

func (c *Conn) Close() { c.fail(errors.New("dbus: closed")) }
