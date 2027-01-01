package main

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"

	"sell-get/internal/edonkey"
	"sell-get/internal/fetch"
	"sell-get/internal/media"
	"sell-get/internal/queue"
	"sell-get/internal/torrent"
)

const (
	usage    = "usage: sell-get talk | add URL… | serve | browser | pack DIR STATE"
	idleFor  = 5 * time.Second
	opened   = "SELL_GET_OPENED"
	tickTime = 500 * time.Millisecond
)

func stateDir() string {
	d := os.Getenv("XDG_STATE_HOME")
	if !filepath.IsAbs(d) {
		d = filepath.Join(os.Getenv("HOME"), ".local/state")
	}
	return filepath.Join(d, "hoangducdt", "get")
}

func socketPath() (string, error) {
	d := os.Getenv("XDG_RUNTIME_DIR")
	if !filepath.IsAbs(d) {
		return "", errors.New("XDG_RUNTIME_DIR is not set")
	}
	return filepath.Join(d, "sell-get.sock"), nil
}

func downloads() string {
	home := os.Getenv("HOME")
	out, err := exec.Command("xdg-user-dir", "DOWNLOAD").Output()
	if d := strings.TrimRight(string(out), "\n"); err == nil && filepath.IsAbs(d) && filepath.Clean(d) != filepath.Clean(home) {
		return filepath.Clean(d)
	}
	return filepath.Join(home, "Downloads")
}

type order struct {
	Proxy    *string           `json:"proxy"`
	GitHub   *string           `json:"github"`
	Hugging  *string           `json:"hugging"`
	Classify *bool             `json:"classify"`
	Style    *string           `json:"style"`
	Op       string            `json:"op"`
	ID       int64             `json:"id"`
	URL      string            `json:"url"`
	Dir      *string           `json:"dir"`
	Name     string            `json:"name"`
	Hash     string            `json:"hash"`
	Visit    fetch.Visit       `json:"visit"`
	Media    *fetch.Media      `json:"media"`
	Whole    bool              `json:"whole"`
	Login    string            `json:"login"`
	Watch    *bool             `json:"watch"`
	Active   *int              `json:"active"`
	Parts    *int              `json:"parts"`
	Limit    *int64            `json:"limit"`
	Words    map[string]string `json:"words"`
	Pick     bool              `json:"pick"`
	Want     []bool            `json:"want"`
	On       bool              `json:"on"`
	Torrent  *torrentSettings  `json:"torrent"`
}

type torrentSettings struct {
	SeedRatio   *int     `json:"seedRatio"`
	SeedMinutes *int     `json:"seedMinutes"`
	MetaTimeout *int     `json:"metaTimeout"`
	Allocate    *bool    `json:"allocate"`
	KeepTorrent *bool    `json:"keepTorrent"`
	Trackers    []string `json:"trackers"`
	NoDHT       *bool    `json:"noDHT"`
	NoLSD       *bool    `json:"noLSD"`
	NoUTP       *bool    `json:"noUTP"`
	NoUPnP      *bool    `json:"noUPnP"`
	Encryption  string   `json:"encryption"`
	Port        *int     `json:"port"`
	Connections *int     `json:"connections"`
	Up          *int64   `json:"up"`
	NoWeb       *bool    `json:"noWebTrackers"`
	WebSources  []string `json:"webSources"`
}

func keep[T any](to *T, from *T) {
	if from != nil {
		*to = *from
	}
}

func (c *torrentSettings) apply(s *torrent.Settings) {
	keep(&s.SeedRatio, c.SeedRatio)
	keep(&s.SeedMinutes, c.SeedMinutes)
	keep(&s.MetaTimeout, c.MetaTimeout)
	keep(&s.Allocate, c.Allocate)
	keep(&s.KeepTorrent, c.KeepTorrent)
	keep(&s.NoDHT, c.NoDHT)
	keep(&s.NoLSD, c.NoLSD)
	keep(&s.NoUTP, c.NoUTP)
	keep(&s.NoUPnP, c.NoUPnP)
	keep(&s.Port, c.Port)
	keep(&s.Connections, c.Connections)
	keep(&s.Up, c.Up)
	keep(&s.NoWeb, c.NoWeb)
	if c.WebSources != nil {
		s.WebSources = c.WebSources
	}
	if c.Trackers != nil {
		s.Trackers = c.Trackers
	}
	if c.Encryption != "" {
		s.Encryption = c.Encryption
	}
}

func sources(links []string) []string {
	out := make([]string, len(links))
	for i, link := range links {
		out[i] = link
		if !strings.Contains(link, ":") && torrent.IsFile(absolute(link)) {
			out[i] = absolute(link)
		}
	}
	return out
}

func absolute(path string) string {
	if p, err := filepath.Abs(path); err == nil {
		return p
	}
	return path
}

type hub struct {
	mu       sync.Mutex
	q        *queue.Queue
	conns    map[chan []byte]net.Conn
	last     time.Time
	home     bool
	shutting bool
}

func (h *hub) send(x any) {
	raw, err := json.Marshal(x)
	if err != nil {
		return
	}
	raw = append(raw, '\n')
	h.mu.Lock()
	defer h.mu.Unlock()
	for ch, c := range h.conns {
		select {
		case ch <- raw:
		default:
			c.Close()
		}
	}
}

func (h *hub) list() map[string]any {
	jobs, s := h.q.List()
	after, leaving := h.q.Leaving()
	return map[string]any{"ev": "jobs", "jobs": jobs, "settings": s, "unsaved": h.q.Unsaved(), "after": after, "leaving": leaving}
}

func (h *hub) obey(o order) any {
	var err error
	switch o.Op {
	case "list":
		h.mu.Lock()
		h.home = true
		h.mu.Unlock()
		return h.list()
	case "add":
		dir := ""
		if o.Dir != nil {
			dir = *o.Dir
		}
		var id int64
		if torrent.IsMagnet(o.URL) || torrent.IsFile(o.URL) || torrent.IsRemote(o.URL) {
			id, err = h.q.AddTorrent(o.URL, dir, o.Pick)
		} else if edonkey.Is(o.URL) {
			if o.Hash != "" {
				err = errors.New("edoptions")
				break
			}
			id, err = h.q.AddDonkey(o.URL, dir, o.Name)
		} else {
			if o.Login != "" && o.Media == nil {
				if o.Visit.Cookie, err = media.LoginCookie(context.Background(), o.Login, o.URL); err != nil {
					break
				}
			}
			id, err = h.q.AddMedia(o.URL, dir, o.Name, o.Hash, o.Visit, o.Media)
		}
		if err == nil {
			return map[string]any{"ev": "added", "id": id}
		}
	case "files":
		var f queue.Files
		if f, err = h.q.Files(o.ID); err == nil {
			return map[string]any{"ev": "files", "id": o.ID, "files": f.Files, "want": f.Want, "got": f.Got, "pick": f.Pick, "sequential": f.Seq, "info": f.Info}
		}
	case "want":
		err = h.q.Want(o.ID, o.Want)
	case "sequential":
		err = h.q.Sequential(o.ID, o.On)
	case "detail":
		r, bad := h.q.Detail(o.ID)
		if err = bad; err == nil {
			return map[string]any{"ev": "detail", "id": o.ID, "trackers": r.Trackers, "peers": r.Peers, "health": r.Health}
		}
	case "parts":
		d, bad := h.q.Parts(o.ID)
		if err = bad; err == nil {
			return map[string]any{"ev": "parts", "id": o.ID, "parts": d.Parts, "lines": d.Lines, "why": d.Why}
		}
	case "look":
		if !fetch.ValidLink(o.URL) || !o.Visit.Valid() || !o.Media.Valid() {
			err = queue.ErrLink
			break
		}
		_, settings := h.q.List()
		found, bad := media.Look(context.Background(), fetch.File{URL: o.URL, Visit: o.Visit, Media: o.Media, Proxy: settings.Proxy}, o.Whole)
		var tr *fetch.Trouble
		if errors.As(bad, &tr) {
			return map[string]any{"ev": "looked", "url": o.URL, "ask": o.ID, "trouble": tr.Code, "detail": tr.Detail}
		}
		return map[string]any{"ev": "looked", "url": o.URL, "ask": o.ID, "found": found}
	case "pause":
		err = h.q.Pause(o.ID)
	case "resume":
		err = h.q.Resume(o.ID)
	case "restart":
		err = h.q.Restart(o.ID)
	case "relink":
		err = h.q.Relink(o.ID, o.URL)
	case "remove":
		err = h.q.Remove(o.ID)
	case "erase":
		err = h.q.Erase(o.ID)
	case "pauseAll":
		h.q.PauseAll()
	case "resumeAll":
		h.q.ResumeAll()
	case "after":
		err = h.q.After(o.Name)
	case "first":
		err = h.q.First(o.ID)
	case "clear":
		h.q.Clear()
	case "set":
		if o.Proxy != nil && !fetch.Endpoint(*o.Proxy, true) || o.GitHub != nil && !fetch.Endpoint(*o.GitHub, false) || o.Hugging != nil && !fetch.Endpoint(*o.Hugging, false) {
			err = queue.ErrLink
			break
		}
		if o.Dir != nil && !queue.Usable(*o.Dir) {
			err = queue.ErrDir
			break
		}
		h.q.Set(func(s *queue.Settings) {
			if o.Proxy != nil {
				s.Proxy = *o.Proxy
			}
			if o.GitHub != nil {
				s.GitHub = *o.GitHub
			}
			if o.Hugging != nil {
				s.Hugging = *o.Hugging
			}
			if o.Classify != nil {
				s.Classify = *o.Classify
			}
			if o.Dir != nil {
				s.Dir = *o.Dir
			}
			if o.Watch != nil {
				s.Watch = *o.Watch
			}
			if o.Active != nil {
				s.Active = *o.Active
			}
			if o.Style != nil {
				s.Look = *o.Style
			}
			if o.Parts != nil {
				s.Parts = *o.Parts
			}
			if o.Limit != nil {
				s.Limit = *o.Limit
			}
			if o.Words != nil {
				s.Words = o.Words
			}
			if o.Torrent != nil {
				o.Torrent.apply(&s.Torrent)
			}
		})
	default:
		err = errors.New("op")
	}
	if err != nil {
		return map[string]any{"ev": "refused", "op": o.Op, "id": o.ID, "why": err.Error()}
	}
	return map[string]any{"ev": "ok", "op": o.Op, "id": o.ID}
}

func (h *hub) serve(c net.Conn) {
	ch := make(chan []byte, 256)
	h.mu.Lock()
	if h.shutting {
		h.mu.Unlock()
		c.Close()
		return
	}
	h.conns[ch] = c
	h.mu.Unlock()
	over := make(chan struct{})
	go func() {
		defer c.Close()
		for {
			select {
			case raw := <-ch:
				c.SetWriteDeadline(time.Now().Add(10 * time.Second))
				if _, err := c.Write(raw); err != nil {
					return
				}
			case <-over:
				return
			}
		}
	}()
	in := bufio.NewScanner(c)
	in.Buffer(make([]byte, 64<<10), 1<<20)
	for in.Scan() {
		var o order
		var answer any = map[string]any{"ev": "refused", "why": "line"}
		if json.Unmarshal(in.Bytes(), &o) == nil {
			if o.Op == "look" {
				go func() {
					raw, _ := json.Marshal(h.obey(o))
					select {
					case ch <- append(raw, '\n'):
					case <-over:
					}
				}()
				continue
			}
			answer = h.obey(o)
		}
		raw, _ := json.Marshal(answer)
		select {
		case ch <- append(raw, '\n'):
		case <-time.After(10 * time.Second):
			c.Close()
		}
	}
	h.mu.Lock()
	delete(h.conns, ch)
	h.last = time.Now()
	h.mu.Unlock()
	close(over)
}

func (h *hub) shut() {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.shutting = true
	for _, c := range h.conns {
		c.Close()
	}
}

func (h *hub) atHome() bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.home
}

func (h *hub) quiet() bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.conns) == 0 && time.Since(h.last) > idleFor
}

func escape(s string) string {
	return strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;").Replace(s)
}

func tell(j queue.Job, words map[string]string) {
	title, icon := words["done"], "emblem-downloads"
	if j.State != queue.Done {
		title, icon = words["failed"], "dialog-error"
	}
	if title == "" {
		return
	}
	exec.Command("notify-send", "-a", "Hoàng Đức Sell", "-i", icon, "--", title, escape(j.Name)).Run()
}

func trash(paths []string) error {
	return exec.Command("gio", append([]string{"trash", "--"}, paths...)...).Run()
}

func leave(how string) {
	verb := map[string]string{"sleep": "suspend", "off": "poweroff"}[how]
	if verb != "" {
		exec.Command("systemctl", verb).Run()
	}
}

func replaced(self string) bool {
	running, err := os.Stat("/proc/self/exe")
	if err != nil {
		return false
	}
	now, err := os.Stat(self)
	return err == nil && now.Mode()&0o111 != 0 && !os.SameFile(running, now)
}

func serve() error {
	self, err := os.Executable()
	if err != nil {
		return err
	}
	renew, err := hold(self)
	if err != nil || !renew {
		return err
	}
	return syscall.Exec(self, []string{self, "serve"}, os.Environ())
}

func hold(self string) (renew bool, err error) {
	path, err := socketPath()
	if err != nil {
		return false, err
	}
	dir := stateDir()
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return false, err
	}
	lock, err := os.OpenFile(filepath.Join(dir, "lock"), os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return false, err
	}
	defer lock.Close()
	if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		return false, errors.New("already running")
	}
	q, err := queue.Open(filepath.Join(dir, "jobs.json"), downloads(), fetch.Tuning{})
	if err != nil {
		return false, err
	}
	os.Remove(path)
	l, err := net.Listen("unix", path)
	if err != nil {
		return false, err
	}
	os.Chmod(path, 0o600)
	h := &hub{q: q, conns: map[chan []byte]net.Conn{}, last: time.Now(), home: os.Getenv(opened) != ""}
	os.Unsetenv(opened)
	q.Changed = func() { h.send(h.list()) }
	q.Ended = func(j queue.Job, w map[string]string) { go tell(j, w) }
	q.Trash = trash
	q.Leave = leave
	q.Start()
	go func() {
		for {
			c, err := l.Accept()
			if err != nil {
				return
			}
			go h.serve(c)
		}
	}()
	quit := make(chan bool, 1)
	icon := &sign{h: h, quit: quit}
	defer icon.away()
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGTERM, syscall.SIGINT, syscall.SIGHUP)
	tick := time.NewTicker(tickTime)
	defer tick.Stop()
	defer q.Close()
	defer h.shut()
	defer l.Close()
	for n := 1; ; n++ {
		select {
		case <-stop:
			return false, nil
		case <-quit:
			h.send(map[string]any{"ev": "bye"})
			time.Sleep(200 * time.Millisecond)
			return false, nil
		case <-tick.C:
		}
		if replaced(self) {
			if h.atHome() {
				os.Setenv(opened, "1")
			}
			return true, nil
		}
		moving, waiting := q.Busy()
		if q.Go() {
			h.send(h.list())
		}
		if n%10 == 0 && (moving || q.Unsaved()) {
			q.Save()
		}
		if n%4 == 1 {
			icon.keep(moving || h.atHome())
		}
		if !moving {
			if _, leaving := q.Leaving(); !waiting && leaving == 0 && !q.Unsaved() && h.quiet() && !icon.held() {
				return false, nil
			}
			continue
		}
		h.send(map[string]any{"ev": "tick", "jobs": q.Tick(tickTime)})
	}
}

func dial() (net.Conn, error) {
	path, err := socketPath()
	if err != nil {
		return nil, err
	}
	for try := range 60 {
		c, err := net.Dial("unix", path)
		if err == nil {
			return c, nil
		}
		if try%20 == 0 {
			self, err := os.Executable()
			if err != nil {
				return nil, err
			}
			p := exec.Command(self, "serve")
			p.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
			p.Dir = "/"
			if err := p.Start(); err != nil {
				return nil, err
			}
			go p.Wait()
		}
		time.Sleep(50 * time.Millisecond)
	}
	return nil, errors.New("the download service does not answer")
}

func talk(in io.Reader, out io.Writer) error {
	c, err := dial()
	if err != nil {
		return err
	}
	go func() {
		io.Copy(c, in)
		c.Close()
	}()
	io.Copy(out, c)
	return nil
}

func add(links []string) error {
	c, err := dial()
	if err != nil {
		return err
	}
	defer c.Close()
	in := bufio.NewReader(c)
	var bad []string
	for _, link := range links {
		if err := json.NewEncoder(c).Encode(map[string]string{"op": "add", "url": link}); err != nil {
			return err
		}
		for {
			line, err := in.ReadBytes('\n')
			if err != nil {
				return err
			}
			var a struct{ Ev, Why string }
			json.Unmarshal(line, &a)
			if a.Ev == "refused" {
				bad = append(bad, a.Why+": "+link)
			}
			if a.Ev == "refused" || a.Ev == "added" {
				break
			}
		}
	}
	if len(bad) > 0 {
		return errors.New(strings.Join(bad, "\n"))
	}
	return nil
}

func main() {
	err := errors.New(usage)
	switch args := os.Args[1:]; {
	case len(args) == 1 && args[0] == "serve":
		err = serve()
	case len(args) == 1 && args[0] == "talk":
		err = talk(os.Stdin, os.Stdout)
	case len(args) == 3 && args[0] == "pack":
		var id, version string
		if id, version, err = pack(args[1], args[2]); err == nil {
			fmt.Println(id, version)
		}
	case len(args) > 0 && args[0] == "browser":
		err = browser(os.Stdin, os.Stdout)
	case len(args) > 1 && args[0] == "add":
		err = add(sources(args[1:]))
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "sell-get:", err)
		if err.Error() == usage {
			os.Exit(64)
		}
		os.Exit(1)
	}
}
