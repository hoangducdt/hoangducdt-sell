package watch

import (
	"bytes"
	"encoding/binary"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"sell-files/internal/ops"

	"golang.org/x/sys/unix"
)

const mask = unix.IN_CREATE | unix.IN_DELETE | unix.IN_MOVED_FROM | unix.IN_MOVED_TO | unix.IN_CLOSE_WRITE |
	unix.IN_ATTRIB | unix.IN_DELETE_SELF | unix.IN_MOVE_SELF | unix.IN_ONLYDIR | unix.IN_EXCL_UNLINK

const (
	soon = 120 * time.Millisecond
	rest = 700 * time.Millisecond
)

type Watcher struct {
	f    *os.File
	fd   int
	tell func(dir string)

	mu   sync.Mutex
	dirs map[string]int
	due  map[string]*time.Timer
	last map[string]time.Time
}

func New(tell func(dir string)) (*Watcher, error) {
	fd, err := unix.InotifyInit1(unix.IN_CLOEXEC | unix.IN_NONBLOCK)
	if err != nil {
		return nil, err
	}
	w := &Watcher{f: os.NewFile(uintptr(fd), "inotify"), fd: fd, tell: tell,
		dirs: map[string]int{}, due: map[string]*time.Timer{}, last: map[string]time.Time{}}
	go w.loop()
	return w, nil
}

func (w *Watcher) Close() error { return w.f.Close() }

func (w *Watcher) Set(dirs []string) {
	w.mu.Lock()
	defer w.mu.Unlock()
	want := map[string]bool{}
	for _, d := range dirs {
		want[d] = true
		if wd, err := unix.InotifyAddWatch(w.fd, d, mask); err == nil {
			w.dirs[d] = wd
		} else {
			delete(w.dirs, d)
		}
	}
	for d, wd := range w.dirs {
		if want[d] {
			continue
		}
		delete(w.dirs, d)
		delete(w.last, d)
		if t := w.due[d]; t != nil {
			t.Stop()
			delete(w.due, d)
		}
		if !w.used(wd) {
			_, _ = unix.InotifyRmWatch(w.fd, uint32(wd))
		}
	}
}

func (w *Watcher) used(wd int) bool {
	for _, x := range w.dirs {
		if x == wd {
			return true
		}
	}
	return false
}

func (w *Watcher) loop() {
	buf := make([]byte, 64<<10)
	for {
		n, err := w.f.Read(buf)
		if err != nil {
			if errors.Is(err, unix.EINTR) {
				continue
			}
			return
		}
		for b := buf[:n]; len(b) >= unix.SizeofInotifyEvent; {
			wd := int(int32(binary.NativeEndian.Uint32(b)))
			what := binary.NativeEndian.Uint32(b[4:])
			size := int(binary.NativeEndian.Uint32(b[12:]))
			name := string(bytes.TrimRight(b[unix.SizeofInotifyEvent:unix.SizeofInotifyEvent+size], "\x00"))
			b = b[unix.SizeofInotifyEvent+size:]
			if what&unix.IN_IGNORED != 0 || w.half(wd, name, what) {
				continue
			}
			w.seen(wd, what&unix.IN_Q_OVERFLOW != 0)
		}
	}
}

func (w *Watcher) half(wd int, name string, what uint32) bool {
	if !ops.IsPart(name) && !unnamed(name, what) {
		return false
	}
	w.mu.Lock()
	dir := ""
	for d, x := range w.dirs {
		if x == wd {
			dir = d
		}
	}
	w.mu.Unlock()
	if dir == "" {
		return false
	}
	if unnamed(name, what) {
		_, err := os.Lstat(filepath.Join(dir, name))
		return errors.Is(err, fs.ErrNotExist)
	}
	return ops.Half(dir, name)
}

func unnamed(name string, what uint32) bool {
	n, ok := strings.CutPrefix(name, "#")
	if !ok || n == "" || what&(unix.IN_CREATE|unix.IN_DELETE|unix.IN_MOVED_FROM|unix.IN_MOVED_TO|unix.IN_DELETE_SELF|unix.IN_MOVE_SELF) != 0 {
		return false
	}
	_, err := strconv.ParseUint(n, 10, 64)
	return err == nil
}

func (w *Watcher) seen(wd int, all bool) {
	w.mu.Lock()
	defer w.mu.Unlock()
	for d, x := range w.dirs {
		if x != wd && !all || w.due[d] != nil {
			continue
		}
		w.due[d] = time.AfterFunc(max(soon, rest-time.Since(w.last[d])), func() { w.fire(d) })
	}
}

func (w *Watcher) fire(d string) {
	w.mu.Lock()
	_, ok := w.dirs[d]
	delete(w.due, d)
	if ok {
		w.last[d] = time.Now()
	}
	w.mu.Unlock()
	if ok {
		w.tell(d)
	}
}
