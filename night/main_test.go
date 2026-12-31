package main

import (
	"bufio"
	"encoding/binary"
	"encoding/json"
	"io"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"testing"
	"time"
)

func TestMain(m *testing.M) {
	if os.Getenv("SELL_NIGHT_AS_ITSELF") != "" {
		main()
		return
	}
	os.Exit(m.Run())
}

type desktop struct {
	t       *testing.T
	l       *net.UnixListener
	c       *net.UnixConn
	dir     string
	seen    chan any
	outputs map[uint32]uint32
	control map[uint32]uint32
	refuse  chan bool
	manager uint32
	gamma   bool
}

type painted struct {
	output uint32
	at     time.Time
	ramps  []byte
}
type gone struct{}
type destroyed struct{ output uint32 }

func u32(vs ...uint32) []byte {
	var b []byte
	for _, v := range vs {
		b = binary.NativeEndian.AppendUint32(b, v)
	}
	return b
}

func (d *desktop) event(object, code uint32, body []byte) {
	d.c.Write(append(u32(object, uint32(8+len(body))<<16|code), body...))
}

func (d *desktop) announce(name uint32, kind string, version uint32) {
	s := append([]byte(kind), 0)
	for len(s)%4 != 0 {
		s = append(s, 0)
	}
	d.event(2, 0, append(append(u32(name, uint32(len(kind)+1)), s...), u32(version)...))
}

func newDesktop(t *testing.T, gamma bool) *desktop {
	t.Helper()
	d := &desktop{t: t, dir: t.TempDir(), seen: make(chan any, 4096), outputs: map[uint32]uint32{}, control: map[uint32]uint32{}, refuse: make(chan bool, 9), gamma: gamma}
	l, err := net.ListenUnix("unix", &net.UnixAddr{Name: filepath.Join(d.dir, "wl"), Net: "unix"})
	if err != nil {
		t.Fatal(err)
	}
	d.l = l
	t.Cleanup(func() { l.Close() })
	return d
}

func (d *desktop) serve() {
	c, err := d.l.AcceptUnix()
	if err != nil {
		return
	}
	d.c = c
	defer func() { d.seen <- gone{} }()
	var held []byte
	var files []int
	for {
		buf, rights := make([]byte, 4096), make([]byte, 256)
		n, on, _, _, err := c.ReadMsgUnix(buf, rights)
		if err != nil || n == 0 {
			return
		}
		if on > 0 {
			ms, _ := syscall.ParseSocketControlMessage(rights[:on])
			for _, m := range ms {
				fds, _ := syscall.ParseUnixRights(&m)
				files = append(files, fds...)
			}
		}
		held = append(held, buf[:n]...)
		for len(held) >= 8 {
			size := binary.NativeEndian.Uint32(held[4:]) >> 16
			if uint32(len(held)) < size {
				break
			}
			files = d.request(binary.NativeEndian.Uint32(held), binary.NativeEndian.Uint32(held[4:])&0xffff, held[8:size], files)
			held = held[size:]
		}
	}
}

func (d *desktop) request(object, code uint32, body []byte, files []int) []int {
	word := func(i int) uint32 { return binary.NativeEndian.Uint32(body[i*4:]) }
	switch {
	case object == 1 && code == 1:
		d.announce(1, "wl_compositor", 6)
		d.announce(10, "wl_output", 4)
		if d.gamma {
			d.announce(5, "zwlr_gamma_control_manager_v1", 1)
		}
		d.announce(11, "wl_output", 4)
	case object == 1 && code == 0:
		d.event(word(0), 0, u32(0))
	case object == 2 && code == 0:
		if name, id := word(0), word(len(body)/4-1); name == 5 {
			d.manager = id
		} else {
			d.outputs[id] = name
		}
	case object == d.manager && code == 0:
		id, output := word(0), d.outputs[word(1)]
		select {
		case <-d.refuse:
			d.event(id, 1, nil)
			return files
		default:
		}
		d.control[id] = output
		d.event(id, 0, u32(256))
	case d.control[object] != 0 && code == 0:
		f := os.NewFile(uintptr(files[0]), "ramps")
		raw, _ := io.ReadAll(f)
		f.Close()
		d.seen <- painted{d.control[object], time.Now(), raw}
		return files[1:]
	case d.control[object] != 0 && code == 1:
		d.seen <- destroyed{d.control[object]}
	}
	return files
}

type program struct {
	cmd   *exec.Cmd
	in    io.WriteCloser
	lines chan report
	over  chan error
}

func begin(t *testing.T, d *desktop) *program {
	t.Helper()
	go d.serve()
	p := &program{cmd: exec.Command(os.Args[0]), lines: make(chan report, 99), over: make(chan error, 1)}
	p.cmd.Env = []string{"SELL_NIGHT_AS_ITSELF=1", "WAYLAND_DISPLAY=wl", "XDG_RUNTIME_DIR=" + d.dir, "GOCOVERDIR=" + t.TempDir()}
	p.in, _ = p.cmd.StdinPipe()
	out, _ := p.cmd.StdoutPipe()
	if err := p.cmd.Start(); err != nil {
		t.Fatal(err)
	}
	read := make(chan struct{})
	go func() {
		defer close(read)
		s := bufio.NewScanner(out)
		for s.Scan() {
			var r report
			json.Unmarshal(s.Bytes(), &r)
			p.lines <- r
		}
	}()
	go func() { <-read; p.over <- p.cmd.Wait() }()
	t.Cleanup(func() { p.cmd.Process.Kill() })
	return p
}

func (p *program) say(s string) { io.WriteString(p.in, s+"\n") }

func blue(x painted) uint16 { return binary.NativeEndian.Uint16(x.ramps[len(x.ramps)-2:]) }

func (d *desktop) until(what string, ok func(any) bool) []any {
	d.t.Helper()
	var all []any
	for end := time.After(6 * time.Second); ; {
		select {
		case x := <-d.seen:
			all = append(all, x)
			if ok(x) {
				return all
			}
		case <-end:
			d.t.Fatalf("never: %s; saw %d things", what, len(all))
		}
	}
}

func warm(limit uint16) func(any) bool {
	return func(x any) bool { p, ok := x.(painted); return ok && blue(p) <= limit }
}
func plain(output uint32) func(any) bool {
	return func(x any) bool { p, ok := x.(painted); return ok && blue(p) == 65535 && p.output == output }
}

func TestWarmsEveryScreenSmoothlyTakesANewTemperatureAndPutsTheColoursBack(t *testing.T) {
	d := newDesktop(t, true)
	p := begin(t, d)
	p.say(`{"temp":4000,"always":true}`)
	seen := d.until("4000 K", warm(45000))
	last, steps := map[uint32]uint16{}, map[uint32]int{}
	for _, x := range seen {
		if s, ok := x.(painted); ok {
			if len(s.ramps) != 256*6 {
				t.Fatal(len(s.ramps))
			}
			if was, had := last[s.output]; had && (blue(s) > was || was-blue(s) > 6000) {
				t.Fatal("a jump", was, blue(s))
			}
			last[s.output] = blue(s)
			steps[s.output]++
		}
	}
	if steps[10] < 5 || steps[11] < 5 {
		t.Fatal(steps)
	}
	pid := p.cmd.Process.Pid
	p.say("nonsense")
	p.say(`{"temp":4000}`)
	p.say(`{"temp":2500,"always":true}`)
	d.until("2500 K", warm(20000))
	if p.cmd.Process.Pid != pid || p.cmd.ProcessState != nil {
		t.Fatal("started again")
	}
	for r := range p.lines {
		if r == (report{Lit: 2, Temp: 2500}) {
			break
		}
	}
	p.cmd.Process.Signal(syscall.SIGTERM)
	back := d.until("gone", func(x any) bool { _, ok := x.(gone); return ok })
	normal := 0
	for _, x := range back {
		if s, ok := x.(painted); ok && blue(s) == 65535 {
			normal++
		}
	}
	if normal != 2 {
		t.Fatal("left with a colour", normal)
	}
	if err := <-p.over; err != nil {
		t.Fatal(err)
	}
}

func TestAKilledProgramOnlyClosesItsConnectionAndAClosedInputEndsIt(t *testing.T) {
	d := newDesktop(t, true)
	p := begin(t, d)
	p.say(`{"temp":4000,"always":true}`)
	d.until("warm", warm(45000))
	p.cmd.Process.Kill()
	d.until("gone", func(x any) bool { _, ok := x.(gone); return ok })

	d = newDesktop(t, true)
	p = begin(t, d)
	p.say(`{"temp":4000,"always":true}`)
	d.until("warm", warm(45000))
	p.in.Close()
	d.until("normal again", plain(10))
	if err := <-p.over; err != nil {
		t.Fatal(err)
	}
}

func TestAScreenThatComesAndGoes(t *testing.T) {
	d := newDesktop(t, true)
	p := begin(t, d)
	p.say(`{"temp":4000,"always":true}`)
	d.until("warm", warm(45000))
	time.Sleep(100 * time.Millisecond)
	d.event(2, 1, u32(10))
	d.until("let go", func(x any) bool { return x == destroyed{10} })
	d.announce(20, "wl_output", 4)
	d.until("the new one is warm at once", func(x any) bool { s, ok := x.(painted); return ok && s.output == 20 && blue(s) < 45000 })
	for r := range p.lines {
		if r.Lit == 1 {
			break
		}
	}
}

func TestAScreenHeldByAnotherProgramIsToldAndAskedForAgain(t *testing.T) {
	d := newDesktop(t, true)
	for range 4 {
		d.refuse <- true
	}
	p := begin(t, d)
	p.say(`{"temp":4000,"always":true}`)
	for r := range p.lines {
		if r.Refused == 2 && r.Lit == 0 {
			break
		}
	}
	d.until("warm without a new order", warm(45000))
	for r := range p.lines {
		if r.Refused == 0 && r.Lit == 2 {
			break
		}
	}
}

func TestNoGammaControlIsAnError(t *testing.T) {
	d := newDesktop(t, false)
	p := begin(t, d)
	select {
	case err := <-p.over:
		if err == nil || p.cmd.ProcessState.ExitCode() != noGamma {
			t.Fatal(err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("still there")
	}
}
