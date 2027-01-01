package kms

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"syscall"
	"unsafe"

	"sell-login/internal/face"
)

const (
	setMaster     = 0x641e
	dropMaster    = 0x641f
	getResources  = 0xa0
	setCrtc       = 0xa2
	setCursor     = 0xa3
	getEncoder    = 0xa6
	getConnector  = 0xa7
	addFb         = 0xae
	dirtyFb       = 0xb1
	createDumb    = 0xb2
	mapDumb       = 0xb3
	connected     = 1
	cursorImage   = 1
	bytesPerPixel = 4
)

type resources struct {
	_, crtcs, connectors, _   uint64
	_, nCrtcs, nConnectors, _ uint32
	_, _, _, _                uint32
}

type mode [17]uint32

func (m *mode) width() uint32  { return m[1] & 0xffff }
func (m *mode) height() uint32 { return m[3] >> 16 }

type connector struct {
	encoders, modes, _, _   uint64
	nModes, _, nEncoders    uint32
	_, id, _, _, connection uint32
	_, _, _, _              uint32
}

type encoder struct{ id, _, _, possibleCrtcs, _ uint32 }

type crtc struct {
	connectors                          uint64
	nConnectors, id, fb, _, _, _, valid uint32
	mode                                mode
}

type cursor struct{ flags, crtc, _, _, _, _, image uint32 }

type dumb struct {
	height, width, bpp, _, handle, pitch uint32
	size                                 uint64
}

type framebuffer struct{ id, width, height, pitch, bpp, depth, handle uint32 }

type dumbMap struct {
	handle, _ uint32
	offset    uint64
}

type dirty struct {
	fb, _, _, _ uint32
	_           uint64
}

type Output struct {
	fd        uintptr
	connector uint32
	set       crtc
	Canvas    face.Canvas
}

type Screens struct {
	cards   []int
	Outputs []*Output
}

func Ioctl(fd, request uintptr, p unsafe.Pointer) error {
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

func call[T any](fd, number uintptr, v *T) error {
	return Ioctl(fd, 3<<30|unsafe.Sizeof(*v)<<16|'d'<<8|number, unsafe.Pointer(v))
}

func at[T any](list []T) uint64 {
	if len(list) == 0 {
		return 0
	}
	return uint64(uintptr(unsafe.Pointer(unsafe.SliceData(list))))
}

func Open() (*Screens, error) {
	paths, _ := filepath.Glob("/dev/dri/card*")
	s := &Screens{}
	var all error
	for _, path := range paths {
		fd, err := syscall.Open(path, syscall.O_RDWR|syscall.O_CLOEXEC, 0)
		if err != nil {
			all = errors.Join(all, fmt.Errorf("%s: %w", path, err))
			continue
		}
		s.cards = append(s.cards, fd)
		found, err := outputs(uintptr(fd))
		if err != nil {
			all = errors.Join(all, fmt.Errorf("%s: %w", path, err))
		}
		s.Outputs = append(s.Outputs, found...)
	}
	if len(s.Outputs) == 0 {
		return nil, errors.Join(errors.New("no usable screen"), all)
	}
	return s, nil
}

func ids(fd uintptr) ([]uint32, []uint32, error) {
	var r resources
	if err := call(fd, getResources, &r); err != nil {
		return nil, nil, err
	}
	crtcs, connectors := make([]uint32, r.nCrtcs), make([]uint32, r.nConnectors)
	r = resources{crtcs: at(crtcs), connectors: at(connectors), nCrtcs: r.nCrtcs, nConnectors: r.nConnectors}
	if err := call(fd, getResources, &r); err != nil {
		return nil, nil, err
	}
	return crtcs[:min(len(crtcs), int(r.nCrtcs))], connectors[:min(len(connectors), int(r.nConnectors))], nil
}

func outputs(fd uintptr) ([]*Output, error) {
	crtcs, connectors, err := ids(fd)
	if err != nil {
		return nil, err
	}
	taken, out := map[uint32]bool{}, []*Output{}
	var all error
	for _, id := range connectors {
		m, encoders, ok := plugged(fd, id)
		if !ok {
			continue
		}
		for _, c := range usable(fd, encoders, crtcs) {
			if taken[c] {
				continue
			}
			o := &Output{fd: fd, connector: id}
			if err := o.show(c, m); err != nil {
				all = errors.Join(all, fmt.Errorf("connector %d: %w", id, err))
				continue
			}
			taken[c] = true
			out = append(out, o)
			break
		}
	}
	return out, all
}

func plugged(fd uintptr, id uint32) (mode, []uint32, bool) {
	c := connector{id: id}
	if call(fd, getConnector, &c) != nil || c.connection != connected || c.nModes == 0 {
		return mode{}, nil, false
	}
	modes, encoders := make([]mode, c.nModes), make([]uint32, c.nEncoders)
	c = connector{id: id, modes: at(modes), nModes: c.nModes, encoders: at(encoders), nEncoders: c.nEncoders}
	if call(fd, getConnector, &c) != nil || c.nModes == 0 {
		return mode{}, nil, false
	}
	return modes[0], encoders[:min(len(encoders), int(c.nEncoders))], true
}

func usable(fd uintptr, encoders, crtcs []uint32) []uint32 {
	var out []uint32
	for _, id := range encoders {
		e := encoder{id: id}
		if call(fd, getEncoder, &e) != nil {
			continue
		}
		for i, c := range crtcs {
			if e.possibleCrtcs>>i&1 == 1 {
				out = append(out, c)
			}
		}
	}
	return out
}

func (o *Output) show(id uint32, m mode) error {
	d := dumb{width: m.width(), height: m.height(), bpp: 8 * bytesPerPixel}
	if err := call(o.fd, createDumb, &d); err != nil {
		return fmt.Errorf("buffer: %w", err)
	}
	fb := framebuffer{width: d.width, height: d.height, pitch: d.pitch, bpp: d.bpp, depth: 24, handle: d.handle}
	if err := call(o.fd, addFb, &fb); err != nil {
		return fmt.Errorf("framebuffer: %w", err)
	}
	to := dumbMap{handle: d.handle}
	if err := call(o.fd, mapDumb, &to); err != nil {
		return fmt.Errorf("map: %w", err)
	}
	pixels, err := syscall.Mmap(int(o.fd), int64(to.offset), int(d.size), syscall.PROT_READ|syscall.PROT_WRITE, syscall.MAP_SHARED)
	if err != nil {
		return fmt.Errorf("mmap: %w", err)
	}
	o.Canvas = face.Canvas{Pix: pixels, Pitch: int(d.pitch), Width: int(d.width), Height: int(d.height)}
	o.set = crtc{nConnectors: 1, id: id, fb: fb.id, valid: 1, mode: m}
	return o.light()
}

func (o *Output) light() error {
	o.set.connectors = uint64(uintptr(unsafe.Pointer(&o.connector)))
	if err := call(o.fd, setCrtc, &o.set); err != nil {
		return err
	}
	o.hideCursor()
	return nil
}

func (o *Output) hideCursor() {
	none := cursor{flags: cursorImage, crtc: o.set.id}
	if err := call(o.fd, setCursor, &none); err != nil && err != syscall.ENXIO {
		fmt.Fprintln(os.Stderr, "cursor:", err)
	}
}

func (o *Output) Present() error {
	d := dirty{fb: o.set.fb}
	err := call(o.fd, dirtyFb, &d)
	if err == syscall.ENOSYS || err == syscall.EOPNOTSUPP {
		return nil
	}
	return err
}

func (s *Screens) Drop() {
	for _, fd := range s.cards {
		if err := Ioctl(uintptr(fd), dropMaster, nil); err != nil {
			fmt.Fprintln(os.Stderr, "drop master:", err)
		}
	}
}

func (s *Screens) Take() {
	for _, fd := range s.cards {
		if err := Ioctl(uintptr(fd), setMaster, nil); err != nil {
			fmt.Fprintln(os.Stderr, "set master:", err)
		}
	}
	for _, o := range s.Outputs {
		if err := o.light(); err != nil {
			fmt.Fprintln(os.Stderr, "light:", err)
		}
	}
}
