package main

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"encoding/binary"
	"fmt"
	"io"
	"net"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"
)

const (
	ioSetMaster  = 0x641e
	ioDropMaster = 0x641f
	kdSetMode    = 0x4b3a
	kdGraphics   = 1
	kdText       = 0
	vtSetMode    = 0x5602
	vtRelDisp    = 0x5605
	vtProcess    = 1
	vtAckAcq     = 2
)

type resources struct {
	fbs, crtcs, connectors, encoders     uint64
	nFbs, nCrtcs, nConnectors, nEncoders uint32
	minW, maxW, minH, maxH               uint32
}

type mode struct {
	clock                                  uint32
	hdisplay, hsyncStart, hsyncEnd, htotal uint16
	hskew, vdisplay, vsyncStart, vsyncEnd  uint16
	vtotal, vscan                          uint16
	vrefresh, flags, kind                  uint32
	name                                   [32]byte
}

type connector struct {
	encoders, modes, props, values        uint64
	nModes, nProps, nEncoders             uint32
	encoder, id, kind, kindID, connection uint32
	mmW, mmH, subpixel, pad               uint32
}

type encoder struct{ id, kind, crtc, possibleCrtcs, possibleClones uint32 }

type crtc struct {
	connectors                                  uint64
	nConnectors, id, fb, x, y, gamma, modeValid uint32
	mode                                        mode
}

type dumb struct {
	height, width, bpp, flags, handle, pitch uint32
	size                                     uint64
}

type framebuffer struct{ id, width, height, pitch, bpp, depth, handle uint32 }

type dumbMap struct {
	handle, pad uint32
	offset      uint64
}

type dirty struct {
	fb, flags, colour, nClips uint32
	clips                     uint64
}

type vtMode struct {
	mode, waitv           byte
	relsig, acqsig, frsig int16
}

func ioctl(fd, request uintptr, p unsafe.Pointer) error {
	for {
		_, _, e := syscall.Syscall(syscall.SYS_IOCTL, fd, request, uintptr(p))
		if e == 0 {
			return nil
		}
		if e != syscall.EINTR && e != syscall.EAGAIN {
			return e
		}
	}
}

func drm(number, size uintptr) uintptr { return 3<<30 | size<<16 | 'd'<<8 | number }

type screen struct {
	fd           uintptr
	set          crtc
	connector    uint32
	pixels       []byte
	pitch, width int
	height       int
	glyphs       []byte
	glyphH       int
}

func openCard(path string) (*screen, error) {
	f, err := syscall.Open(path, syscall.O_RDWR|syscall.O_CLOEXEC, 0)
	if err != nil {
		return nil, err
	}
	s := &screen{fd: uintptr(f)}
	var r resources
	if err := ioctl(s.fd, drm(0xa0, unsafe.Sizeof(r)), unsafe.Pointer(&r)); err != nil {
		return nil, fmt.Errorf("resources: %w", err)
	}
	if r.nCrtcs == 0 || r.nConnectors == 0 {
		return nil, fmt.Errorf("no outputs")
	}
	crtcs, connectors := make([]uint32, r.nCrtcs), make([]uint32, r.nConnectors)
	r = resources{crtcs: uint64(uintptr(unsafe.Pointer(&crtcs[0]))), connectors: uint64(uintptr(unsafe.Pointer(&connectors[0]))), nCrtcs: r.nCrtcs, nConnectors: r.nConnectors}
	if err := ioctl(s.fd, drm(0xa0, unsafe.Sizeof(r)), unsafe.Pointer(&r)); err != nil {
		return nil, fmt.Errorf("resources: %w", err)
	}
	for _, id := range connectors {
		c := connector{id: id}
		if ioctl(s.fd, drm(0xa7, unsafe.Sizeof(c)), unsafe.Pointer(&c)) != nil || c.connection != 1 || c.nModes == 0 {
			continue
		}
		modes, encoders := make([]mode, c.nModes), make([]uint32, max(c.nEncoders, 1))
		c = connector{id: id, modes: uint64(uintptr(unsafe.Pointer(&modes[0]))), nModes: c.nModes, encoders: uint64(uintptr(unsafe.Pointer(&encoders[0]))), nEncoders: c.nEncoders}
		if err := ioctl(s.fd, drm(0xa7, unsafe.Sizeof(c)), unsafe.Pointer(&c)); err != nil {
			continue
		}
		for _, eid := range encoders {
			e := encoder{id: eid}
			if ioctl(s.fd, drm(0xa6, unsafe.Sizeof(e)), unsafe.Pointer(&e)) != nil {
				continue
			}
			for i, cid := range crtcs {
				if e.possibleCrtcs>>i&1 == 1 {
					s.connector = id
					return s, s.show(cid, modes[0])
				}
			}
		}
	}
	return nil, fmt.Errorf("nothing is connected")
}

func (s *screen) show(id uint32, m mode) error {
	d := dumb{width: uint32(m.hdisplay), height: uint32(m.vdisplay), bpp: 32}
	if err := ioctl(s.fd, drm(0xb2, unsafe.Sizeof(d)), unsafe.Pointer(&d)); err != nil {
		return fmt.Errorf("buffer: %w", err)
	}
	fb := framebuffer{width: d.width, height: d.height, pitch: d.pitch, bpp: 32, depth: 24, handle: d.handle}
	if err := ioctl(s.fd, drm(0xae, unsafe.Sizeof(fb)), unsafe.Pointer(&fb)); err != nil {
		return fmt.Errorf("framebuffer: %w", err)
	}
	at := dumbMap{handle: d.handle}
	if err := ioctl(s.fd, drm(0xb3, unsafe.Sizeof(at)), unsafe.Pointer(&at)); err != nil {
		return fmt.Errorf("map: %w", err)
	}
	p, err := syscall.Mmap(int(s.fd), int64(at.offset), int(d.size), syscall.PROT_READ|syscall.PROT_WRITE, syscall.MAP_SHARED)
	if err != nil {
		return fmt.Errorf("mmap: %w", err)
	}
	s.pixels, s.pitch, s.width, s.height = p, int(d.pitch), int(d.width), int(d.height)
	s.set = crtc{nConnectors: 1, id: id, fb: fb.id, modeValid: 1, mode: m}
	return s.light()
}

func (s *screen) light() error {
	s.set.connectors = uint64(uintptr(unsafe.Pointer(&s.connector)))
	return ioctl(s.fd, drm(0xa2, unsafe.Sizeof(s.set)), unsafe.Pointer(&s.set))
}

func (s *screen) present() {
	d := dirty{fb: s.set.fb}
	if err := ioctl(s.fd, drm(0xb1, unsafe.Sizeof(d)), unsafe.Pointer(&d)); err != nil && err != syscall.ENOSYS {
		fmt.Fprintln(os.Stderr, "present:", err)
	}
}

func (s *screen) box(x, y, w, h int, colour uint32) {
	for j := max(y, 0); j < min(y+h, s.height); j++ {
		for i := max(x, 0); i < min(x+w, s.width); i++ {
			binary.LittleEndian.PutUint32(s.pixels[j*s.pitch+i*4:], colour)
		}
	}
}

func (s *screen) text(x, y, zoom int, words string, colour uint32) {
	for _, r := range words {
		if r > 126 {
			r = '?'
		}
		for j := range s.glyphH {
			bits := s.glyphs[int(r)*s.glyphH+j]
			for i := range 8 {
				if bits>>(7-i)&1 == 1 {
					s.box(x+i*zoom, y+j*zoom, zoom, zoom, colour)
				}
			}
		}
		x += 8 * zoom
	}
}

func loadFont() ([]byte, int, error) {
	raw, err := os.ReadFile("/usr/share/kbd/consolefonts/default8x16.psfu.gz")
	if err != nil {
		return nil, 0, err
	}
	z, err := gzip.NewReader(bytes.NewReader(raw))
	if err != nil {
		return nil, 0, err
	}
	b, err := io.ReadAll(z)
	if err != nil || len(b) < 32 || binary.LittleEndian.Uint32(b) != 0x864ab572 {
		return nil, 0, fmt.Errorf("font: not PSF2")
	}
	return b[binary.LittleEndian.Uint32(b[8:]):], int(binary.LittleEndian.Uint32(b[24:])), nil
}

func signIn(user, password, session string) string {
	c, err := net.Dial("unix", "/run/sell-login-pam.sock")
	if err != nil {
		return err.Error()
	}
	defer c.Close()
	fmt.Fprintf(c, "%s\n%s\n", user, session)
	for in := bufio.NewScanner(c); in.Scan(); {
		kind, rest, _ := strings.Cut(in.Text(), " ")
		switch kind {
		case "secret", "ask":
			fmt.Fprintf(c, "%s\n", password)
		case "done":
			return ""
		case "failed":
			return rest
		}
	}
	return "The sign-in service closed the connection"
}

func run() error {
	tty := os.Stdin.Fd()
	var old syscall.Termios
	if err := ioctl(tty, syscall.TCGETS, unsafe.Pointer(&old)); err != nil {
		return fmt.Errorf("stdin is not a terminal: %w", err)
	}
	raw := old
	raw.Lflag &^= syscall.ECHO | syscall.ICANON | syscall.ISIG
	raw.Iflag &^= syscall.ICRNL
	const flushAndSet = syscall.TCSETS + 2
	if err := ioctl(tty, flushAndSet, unsafe.Pointer(&raw)); err != nil {
		return err
	}
	defer ioctl(tty, flushAndSet, unsafe.Pointer(&old))

	cards, _ := filepath.Glob("/dev/dri/card*")
	var s *screen
	var err error
	for _, card := range cards {
		if s, err = openCard(card); err == nil {
			break
		}
		fmt.Fprintln(os.Stderr, card, err)
	}
	if s == nil || err != nil {
		return fmt.Errorf("no usable screen among %v: %w", cards, err)
	}
	if s.glyphs, s.glyphH, err = loadFont(); err != nil {
		return err
	}
	signals := make(chan os.Signal, 4)
	signal.Notify(signals, syscall.SIGUSR1, syscall.SIGUSR2, syscall.SIGTERM)
	vt := vtMode{mode: vtProcess, relsig: int16(syscall.SIGUSR1), acqsig: int16(syscall.SIGUSR2)}
	if err := ioctl(tty, vtSetMode, unsafe.Pointer(&vt)); err != nil {
		return fmt.Errorf("vt mode: %w", err)
	}
	defer func() {
		syscall.Syscall(syscall.SYS_IOCTL, tty, kdSetMode, kdText)
		ioctl(tty, vtSetMode, unsafe.Pointer(&vtMode{}))
	}()
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, tty, kdSetMode, kdGraphics); e != 0 {
		return fmt.Errorf("graphics mode: %w", e)
	}

	keys := make(chan byte)
	go func() {
		b := make([]byte, 1)
		for {
			if n, err := os.Stdin.Read(b); err != nil || n == 0 {
				close(keys)
				return
			}
			keys <- b[0]
		}
	}()

	fields, at, message, visible := [2][]byte{}, 0, "", true
	draw := func() {
		if !visible {
			return
		}
		s.box(0, 0, s.width, s.height, 0x14202b)
		x, y := s.width/2-240, s.height/2-140
		s.text(x, y, 3, "Sell rescue sign-in", 0xf2f4f6)
		for i, label := range []string{"User", "Password"} {
			top := y + 80 + i*80
			s.text(x, top, 1, label, 0x9fb0c0)
			edge := uint32(0x41566a)
			if i == at {
				edge = 0x7fc8ff
			}
			s.box(x, top+20, 480, 40, edge)
			s.box(x+2, top+22, 476, 36, 0x1d2d3b)
			value := string(fields[i])
			if i == 1 {
				value = strings.Repeat("*", len(value))
			}
			s.text(x+10, top+24, 2, value, 0xffffff)
		}
		s.text(x, y+260, 1, message, 0xffb4a8)
		s.present()
	}
	draw()
	for {
		select {
		case g := <-signals:
			switch g {
			case syscall.SIGUSR1:
				visible = false
				if err := ioctl(s.fd, ioDropMaster, nil); err != nil {
					fmt.Fprintln(os.Stderr, "drop master:", err)
				}
				syscall.Syscall(syscall.SYS_IOCTL, tty, vtRelDisp, 1)
			case syscall.SIGUSR2:
				syscall.Syscall(syscall.SYS_IOCTL, tty, vtRelDisp, vtAckAcq)
				if err := ioctl(s.fd, ioSetMaster, nil); err != nil {
					fmt.Fprintln(os.Stderr, "set master:", err)
				}
				visible = true
				if err := s.light(); err != nil {
					fmt.Fprintln(os.Stderr, "light:", err)
				}
				draw()
			default:
				return nil
			}
		case k, ok := <-keys:
			if !ok {
				return fmt.Errorf("the keyboard closed")
			}
			switch {
			case k == '\t':
				at = 1 - at
			case k == '\r' && at == 0:
				at = 1
			case k == '\r':
				message = "Checking..."
				draw()
				message = signIn(string(fields[0]), string(fields[1]), "trial")
				clear(fields[1])
				fields[1] = fields[1][:0]
				if message == "" {
					return waitAway(signals, s, tty)
				}
			case k == 127 || k == 8:
				if n := len(fields[at]); n > 0 {
					fields[at] = fields[at][:n-1]
				}
			case k >= 32 && k < 127 && len(fields[at]) < 28:
				fields[at] = append(fields[at], k)
			}
			draw()
		}
	}
}

func waitAway(signals chan os.Signal, s *screen, tty uintptr) error {
	for g := range signals {
		if g == syscall.SIGUSR1 {
			err := ioctl(s.fd, ioDropMaster, nil)
			syscall.Syscall(syscall.SYS_IOCTL, tty, vtRelDisp, 1)
			return err
		}
	}
	return nil
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "sell-login-rescue:", err)
		os.Exit(1)
	}
}
