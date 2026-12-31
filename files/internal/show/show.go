package show

import (
	"encoding/json"
	"errors"
	"net/url"
	"os"
	"os/exec"
	"path"
	"strings"
	"sync"
	"time"

	"github.com/godbus/dbus/v5"

	"sell-files/internal/paths"
)

const (
	BusName    = "org.freedesktop.FileManager1"
	ObjectPath = dbus.ObjectPath("/org/freedesktop/FileManager1")
	most       = 20
)

type Window struct {
	Folder string
	Pick   []string
}

type Service struct {
	conn  *dbus.Conn
	open  func(w Window, token string) (wait func(), err error)
	idle  time.Duration
	mu    sync.Mutex
	busy  int
	timer *time.Timer
	once  sync.Once
	done  chan struct{}
}

func local(uri string) string {
	u, err := url.Parse(uri)
	if err != nil || u.Scheme != "file" || !strings.HasPrefix(u.Path, "/") || strings.ContainsRune(u.Path, 0) {
		return ""
	}
	return path.Clean(u.Path)
}

func Folders(uris []string) []Window {
	var out []Window
	for _, u := range uris {
		if p := local(u); p != "" && len(out) < most {
			out = append(out, Window{Folder: p})
		}
	}
	return out
}

func Items(uris []string) []Window {
	var out []Window
	at := map[string]int{}
	for _, u := range uris {
		p := local(u)
		if p == "" {
			continue
		}
		dir := path.Dir(p)
		i, seen := at[dir]
		if !seen {
			if len(out) == most {
				continue
			}
			i = len(out)
			at[dir] = i
			out = append(out, Window{Folder: dir})
		}
		if p != dir {
			out[i].Pick = append(out[i].Pick, paths.Encode(p))
		}
	}
	return out
}

func App(script string) func(Window, string) (func(), error) {
	return func(w Window, token string) (func(), error) {
		cmd := exec.Command(script, "files", w.Folder)
		cmd.Env = os.Environ()
		if len(w.Pick) > 0 {
			b, _ := json.Marshal(w.Pick)
			cmd.Env = append(cmd.Env, "SELL_SHOW="+string(b))
		}
		if token != "" && !strings.ContainsRune(token, 0) {
			cmd.Env = append(cmd.Env, "XDG_ACTIVATION_TOKEN="+token, "DESKTOP_STARTUP_ID="+token)
		}
		if err := cmd.Start(); err != nil {
			return nil, err
		}
		return func() { _ = cmd.Wait() }, nil
	}
}

func Start(conn *dbus.Conn, open func(Window, string) (func(), error), idle time.Duration) (*Service, error) {
	s := &Service{conn: conn, open: open, idle: idle, done: make(chan struct{})}
	s.timer = time.AfterFunc(idle, s.leave)
	if err := conn.Export(s, ObjectPath, BusName); err != nil {
		return nil, err
	}
	reply, err := conn.RequestName(BusName, dbus.NameFlagDoNotQueue)
	if err != nil {
		return nil, err
	}
	if reply != dbus.RequestNameReplyPrimaryOwner {
		return nil, errors.New("show: " + BusName + " is already owned")
	}
	return s, nil
}

func (s *Service) Finished() <-chan struct{} { return s.done }

func (s *Service) leave() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.busy == 0 {
		s.once.Do(func() { close(s.done) })
	}
}

func (s *Service) show(list []Window, token string) *dbus.Error {
	for i, w := range list {
		if i > 0 {
			token = ""
		}
		s.mu.Lock()
		s.busy++
		s.mu.Unlock()
		wait, err := s.open(w, token)
		if err != nil {
			s.closed()
			return dbus.MakeFailedError(err)
		}
		go func() {
			wait()
			s.closed()
		}()
	}
	return nil
}

func (s *Service) closed() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.busy--
	if s.busy == 0 {
		s.timer.Reset(s.idle)
	}
}

func (s *Service) ShowFolders(uris []string, token string) *dbus.Error {
	return s.show(Folders(uris), token)
}

func (s *Service) ShowItems(uris []string, token string) *dbus.Error {
	return s.show(Items(uris), token)
}

func (s *Service) ShowItemProperties(uris []string, token string) *dbus.Error {
	return s.show(Items(uris), token)
}
