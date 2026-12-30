package way

import (
	"encoding/binary"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"syscall"
	"time"
)

const (
	displayID  = 1
	registryID = 2

	managerName = "zwlr_gamma_control_manager_v1"
	mostMessage = 1 << 16
	writeWait   = 5 * time.Second
)

var ErrNoGamma = errors.New("the compositor has no gamma control")

type Screen struct {
	global  uint32
	version uint32
	output  uint32
	control uint32
	Size    int
	Refused bool
}

type Conn struct {
	c       *net.UnixConn
	next    uint32
	manager uint32
	names   map[uint32]*Screen
	events  chan message
	err     error
	folder  string
}

type message struct {
	object uint32
	code   uint16
	body   []byte
}

func address() (string, error) {
	name, run := os.Getenv("WAYLAND_DISPLAY"), os.Getenv("XDG_RUNTIME_DIR")
	if name == "" {
		name = "wayland-0"
	}
	if filepath.IsAbs(name) {
		return name, nil
	}
	if run == "" {
		return "", errors.New("no XDG_RUNTIME_DIR")
	}
	return filepath.Join(run, name), nil
}

func Dial() (*Conn, error) {
	path, err := address()
	if err != nil {
		return nil, err
	}
	c, err := net.DialUnix("unix", nil, &net.UnixAddr{Name: path, Net: "unix"})
	if err != nil {
		return nil, err
	}
	w := &Conn{c: c, next: registryID, names: map[uint32]*Screen{}, events: make(chan message, 64), folder: os.Getenv("XDG_RUNTIME_DIR")}
	go w.read()
	if err := w.start(); err != nil {
		c.Close()
		return nil, err
	}
	return w, nil
}

func (w *Conn) Close() { w.c.Close() }

func (w *Conn) Events() <-chan message { return w.events }

func (w *Conn) Screens() []*Screen {
	out := make([]*Screen, 0, len(w.names))
	for _, s := range w.names {
		out = append(out, s)
	}
	return out
}

func (w *Conn) id() uint32 {
	w.next++
	return w.next
}

func words(vs ...uint32) []byte {
	var out []byte
	for _, v := range vs {
		out = binary.NativeEndian.AppendUint32(out, v)
	}
	return out
}

func text(s string) []byte {
	out := words(uint32(len(s) + 1))
	out = append(out, s...)
	return append(out, make([]byte, 4-len(s)%4)...)
}

func (w *Conn) send(object uint32, code uint16, body, rights []byte) error {
	raw := words(object, uint32(8+len(body))<<16|uint32(code))
	raw = append(raw, body...)
	w.c.SetWriteDeadline(time.Now().Add(writeWait))
	n, _, err := w.c.WriteMsgUnix(raw, rights, nil)
	if err == nil && n < len(raw) {
		_, err = w.c.Write(raw[n:])
	}
	return err
}

func (w *Conn) read() {
	defer close(w.events)
	var held []byte
	buf := make([]byte, 16<<10)
	for {
		n, err := w.c.Read(buf)
		held = append(held, buf[:n]...)
		for len(held) >= 8 {
			size := int(binary.NativeEndian.Uint32(held[4:]) >> 16)
			if size < 8 || size > mostMessage {
				w.err = errors.New("a message that makes no sense")
				return
			}
			if len(held) < size {
				break
			}
			w.events <- message{binary.NativeEndian.Uint32(held), uint16(binary.NativeEndian.Uint32(held[4:])), append([]byte(nil), held[8:size]...)}
			held = held[size:]
		}
		if err != nil {
			w.err = err
			return
		}
	}
}

func (w *Conn) Err() error {
	if w.err == nil {
		return errors.New("the compositor closed the connection")
	}
	return w.err
}

func (w *Conn) start() error {
	if err := w.send(displayID, 1, words(registryID), nil); err != nil {
		return err
	}
	done := w.id()
	if err := w.send(displayID, 0, words(done), nil); err != nil {
		return err
	}
	late := time.After(writeWait)
	for {
		select {
		case m, ok := <-w.events:
			if !ok {
				return w.Err()
			}
			if m.object == done {
				if w.manager == 0 {
					return ErrNoGamma
				}
				return nil
			}
			if _, err := w.Handle(m); err != nil {
				return err
			}
		case <-late:
			return errors.New("the compositor does not answer")
		}
	}
}

func (w *Conn) bind(name uint32, kind string, version uint32) (uint32, error) {
	id := w.id()
	return id, w.send(registryID, 0, append(append(words(name), text(kind)...), words(version, id)...), nil)
}

func (w *Conn) ask(s *Screen) error {
	if w.manager == 0 || s.control != 0 {
		return nil
	}
	s.control, s.Size = w.id(), 0
	return w.send(w.manager, 0, words(s.control, s.output), nil)
}

func (w *Conn) AskAgain() error {
	for _, s := range w.names {
		if s.Refused {
			if err := w.ask(s); err != nil {
				return err
			}
		}
	}
	return nil
}

func global(body []byte) (name uint32, kind string, version uint32, ok bool) {
	if len(body) < 8 {
		return
	}
	name = binary.NativeEndian.Uint32(body)
	n := int(binary.NativeEndian.Uint32(body[4:]))
	padded := (n + 3) &^ 3
	if n < 1 || n > len(body) || len(body) < 8+padded+4 {
		return
	}
	return name, string(body[8 : 8+n-1]), binary.NativeEndian.Uint32(body[8+padded:]), true
}

func (w *Conn) Handle(m message) (changed bool, err error) {
	first := func() uint32 {
		if len(m.body) < 4 {
			return 0
		}
		return binary.NativeEndian.Uint32(m.body)
	}
	switch {
	case m.object == displayID && m.code == 0:
		detail := ""
		if len(m.body) > 12 {
			detail = string(m.body[12:])
		}
		return false, fmt.Errorf("the compositor refused a request: %q", detail)
	case m.object == registryID && m.code == 0:
		name, kind, version, ok := global(m.body)
		if !ok {
			return false, errors.New("a message that makes no sense")
		}
		if kind == managerName && w.manager == 0 {
			if w.manager, err = w.bind(name, kind, 1); err != nil {
				return false, err
			}
			for _, s := range w.names {
				if err := w.ask(s); err != nil {
					return false, err
				}
			}
		}
		if kind == "wl_output" {
			s := &Screen{global: name, version: min(version, 3)}
			if s.output, err = w.bind(name, kind, s.version); err != nil {
				return false, err
			}
			w.names[name] = s
			return false, w.ask(s)
		}
	case m.object == registryID && m.code == 1:
		s := w.names[first()]
		if s == nil {
			return false, nil
		}
		delete(w.names, s.global)
		if err := w.drop(s); err != nil {
			return false, err
		}
		if s.version >= 3 {
			err = w.send(s.output, 0, nil, nil)
		}
		return true, err
	default:
		for _, s := range w.names {
			if s.control == 0 || s.control != m.object {
				continue
			}
			if m.code == 0 {
				s.Size, s.Refused = int(first()), false
				return true, nil
			}
			s.Size, s.Refused = 0, true
			return true, w.drop(s)
		}
	}
	return false, nil
}

func (w *Conn) drop(s *Screen) error {
	if s.control == 0 {
		return nil
	}
	id := s.control
	s.control = 0
	return w.send(id, 1, nil, nil)
}

func (w *Conn) Paint(s *Screen, ramps []byte) error {
	if s.control == 0 || s.Size == 0 || len(ramps) != s.Size*6 {
		return nil
	}
	f, err := os.CreateTemp(w.folder, ".sell-night-*")
	if err != nil {
		return err
	}
	defer f.Close()
	if err := os.Remove(f.Name()); err != nil {
		return err
	}
	if _, err := f.Write(ramps); err != nil {
		return err
	}
	if _, err := f.Seek(0, 0); err != nil {
		return err
	}
	return w.send(s.control, 0, nil, syscall.UnixRights(int(f.Fd())))
}
