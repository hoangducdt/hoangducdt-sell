package edonkey

import (
	"context"
	"crypto/md5"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	Daemon      = "amuled"
	Remote      = "amulecmd"
	usualTCP    = 4662
	usualUDP    = 4672
	listAge     = 7 * 24 * time.Hour
	largestList = 4 << 20
	answerTime  = 20 * time.Second
	startTime   = 30 * time.Second
	stopTime    = 20 * time.Second
	pollEvery   = time.Second
)

var (
	ErrMissing = errors.New("amule")
	ErrStopped = errors.New("amuled stopped")
	ErrProxy   = errors.New("edproxy")
	Lists      = map[string]string{
		"server.met": "https://upd.emule-security.org/server.met",
		"nodes.dat":  "https://upd.emule-security.org/nodes.dat",
	}
)

type Engine struct {
	dir    string
	Linger time.Duration
	More   []string
	Lists  map[string]string

	life     sync.Mutex
	mu       sync.Mutex
	alive    bool
	settings Settings
	applied  Settings
	users    int
	daemon   *exec.Cmd
	over     chan struct{}
	rest     *time.Timer
	gone     map[string]bool
	busy     map[string]chan struct{}

	poll     sync.Mutex
	polled   time.Time
	loads    map[string]Progress
	finished map[string]string
}

func NewEngine(dir string) *Engine {
	return &Engine{dir: dir, Linger: time.Minute, Lists: Lists, gone: map[string]bool{}, busy: map[string]chan struct{}{}}
}

func Installed() bool {
	for _, name := range []string{Daemon, Remote} {
		if _, err := exec.LookPath(name); err != nil {
			return false
		}
	}
	return true
}

func (e *Engine) incoming() string { return filepath.Join(e.dir, "Incoming") }

func (e *Engine) Configure(s Settings) {
	e.mu.Lock()
	e.settings = s
	stale := e.stale()
	e.mu.Unlock()
	if stale {
		go e.renew()
	}
}

func (e *Engine) stale() bool {
	return e.alive && (e.settings.Proxy != e.applied.Proxy || e.settings.NoUPnP != e.applied.NoUPnP)
}

func (e *Engine) renew() {
	e.life.Lock()
	defer e.life.Unlock()
	e.shed()
}

func (e *Engine) shed() {
	e.mu.Lock()
	c, over, stale := e.daemon, e.over, e.stale()
	e.mu.Unlock()
	if c != nil && stale {
		end(c, over)
		e.dead()
	}
}

func fresh(path string) bool {
	st, err := os.Stat(path)
	return err == nil && st.Size() > 0 && time.Since(st.ModTime()) < listAge
}

func fetchList(ctx context.Context, client *http.Client, link, to string) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, link, nil)
	if err != nil {
		return err
	}
	res, err := client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, largestList+1))
	if err != nil {
		return err
	}
	if res.StatusCode != http.StatusOK || len(raw) < 4 || len(raw) > largestList || strings.HasPrefix(strings.TrimSpace(string(raw[:4])), "<") {
		return errors.New("list: " + res.Status)
	}
	return writeWhole(to, raw)
}

func writeWhole(path string, raw []byte) error {
	next := path + ".new"
	if err := os.WriteFile(next, raw, 0o600); err != nil {
		return err
	}
	return os.Rename(next, path)
}

func (e *Engine) fetchLists(ctx context.Context, client *http.Client) {
	ctx, stop := context.WithTimeout(ctx, startTime)
	defer stop()
	var all sync.WaitGroup
	for name, link := range e.Lists {
		path := filepath.Join(e.dir, name)
		if !fresh(path) {
			all.Go(func() { _ = fetchList(ctx, client, link, path) })
		}
	}
	all.Wait()
}

func freePort(network string, wanted int) (int, error) {
	for _, port := range []int{wanted, 0} {
		at := net.JoinHostPort("", strconv.Itoa(port))
		if network == "udp" {
			if c, err := net.ListenPacket("udp4", at); err == nil {
				defer c.Close()
				return c.LocalAddr().(*net.UDPAddr).Port, nil
			}
			continue
		}
		if l, err := net.Listen("tcp4", at); err == nil {
			defer l.Close()
			return l.Addr().(*net.TCPAddr).Port, nil
		}
	}
	return 0, errors.New("no free port")
}

func (e *Engine) prepare(s Settings) error {
	for _, dir := range []string{e.dir, filepath.Join(e.dir, "Temp"), e.incoming()} {
		if err := os.MkdirAll(dir, 0o700); err != nil {
			return err
		}
	}
	var ports [3]int
	for i, ask := range []struct {
		network string
		port    int
	}{{"tcp", usualTCP}, {"udp", usualUDP}, {"tcp", 0}} {
		port, err := freePort(ask.network, ask.port)
		if err != nil {
			return err
		}
		ports[i] = port
	}
	random := make([]byte, 32)
	if _, err := rand.Read(random); err != nil {
		return err
	}
	sum := md5.Sum(random)
	secret := hex.EncodeToString(sum[:])
	if err := writeWhole(filepath.Join(e.dir, "amule.conf"), []byte(daemonConfig(e.dir, s, ports, secret, e.More))); err != nil {
		return err
	}
	return writeWhole(filepath.Join(e.dir, "remote.conf"), []byte(remoteConfig(ports[2], secret)))
}

func (e *Engine) Acquire(ctx context.Context, client *http.Client) error {
	if !Installed() {
		return ErrMissing
	}
	if err := os.MkdirAll(e.dir, 0o700); err != nil {
		return err
	}
	if !e.reachable() {
		return ErrProxy
	}
	e.fetchLists(ctx, client)
	e.life.Lock()
	defer e.life.Unlock()
	if err := ctx.Err(); err != nil {
		return err
	}
	e.shed()
	if !e.running() {
		if err := e.start(ctx); err != nil {
			return err
		}
	}
	e.mu.Lock()
	defer e.mu.Unlock()
	if e.rest != nil {
		e.rest.Stop()
		e.rest = nil
	}
	e.users++
	return nil
}

func (e *Engine) reachable() bool {
	e.mu.Lock()
	defer e.mu.Unlock()
	return proxyFits(e.settings.Proxy)
}

func (e *Engine) start(ctx context.Context) error {
	e.mu.Lock()
	settings := e.settings
	if !proxyFits(settings.Proxy) {
		e.mu.Unlock()
		return ErrProxy
	}
	e.applied, e.alive = settings, true
	e.mu.Unlock()
	c, over, err := e.launch(ctx, settings)
	if err != nil {
		e.dead()
		return err
	}
	e.mu.Lock()
	e.daemon, e.over = c, over
	for hash := range e.gone {
		e.cancel(hash)
	}
	e.mu.Unlock()
	return nil
}

func (e *Engine) dead() {
	e.mu.Lock()
	e.daemon, e.alive = nil, false
	e.purge()
	e.mu.Unlock()
}

func (e *Engine) launch(ctx context.Context, settings Settings) (*exec.Cmd, chan struct{}, error) {
	if err := e.prepare(settings); err != nil {
		return nil, nil, err
	}
	c := exec.Command(Daemon, "-c", e.dir)
	c.Env = append(os.Environ(), "LC_ALL=C.UTF-8")
	c.Dir = e.dir
	c.SysProcAttr = &syscall.SysProcAttr{Setpgid: true, Pdeathsig: syscall.SIGTERM}
	started, over := make(chan error, 1), make(chan struct{})
	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()
		err := c.Start()
		started <- err
		if err == nil {
			_ = c.Wait()
		}
		close(over)
	}()
	if err := <-started; err != nil {
		return nil, nil, err
	}
	deadline := time.Now().Add(startTime)
	for {
		if _, err := e.command(ctx, "status"); err == nil {
			return c, over, nil
		}
		select {
		case <-over:
			return nil, nil, ErrStopped
		case <-ctx.Done():
			end(c, over)
			return nil, nil, ctx.Err()
		case <-time.After(300 * time.Millisecond):
		}
		if time.Now().After(deadline) {
			end(c, over)
			return nil, nil, ErrStopped
		}
	}
}

func end(c *exec.Cmd, over chan struct{}) {
	_ = c.Process.Signal(syscall.SIGTERM)
	select {
	case <-over:
	case <-time.After(stopTime):
		_ = c.Process.Kill()
		<-over
	}
}

func (e *Engine) command(ctx context.Context, order string) (string, error) {
	ctx, stop := context.WithTimeout(ctx, answerTime)
	defer stop()
	c := exec.CommandContext(ctx, Remote, "-f", filepath.Join(e.dir, "remote.conf"), "-c", order)
	c.Env = append(os.Environ(), "LC_ALL=C.UTF-8", "HOME="+e.dir)
	c.WaitDelay = time.Second
	out, err := c.Output()
	text := string(out)
	if err == nil && !strings.Contains(text, "Connection established") {
		err = ErrStopped
	}
	return text, err
}

func (e *Engine) Release() {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.users--
	if e.users == 0 && e.daemon != nil {
		e.rest = time.AfterFunc(e.Linger, func() { e.stop(false) })
	}
}

func (e *Engine) stop(evenBusy bool) {
	e.life.Lock()
	defer e.life.Unlock()
	e.mu.Lock()
	c, over, users := e.daemon, e.over, e.users
	e.mu.Unlock()
	if c == nil || users > 0 && !evenBusy {
		return
	}
	end(c, over)
	e.dead()
}

func (e *Engine) Close() { e.stop(true) }

func (e *Engine) running() bool {
	e.mu.Lock()
	c, over := e.daemon, e.over
	e.mu.Unlock()
	if c == nil {
		return false
	}
	select {
	case <-over:
		return false
	default:
		return true
	}
}

func (e *Engine) Look(ctx context.Context) (map[string]Progress, map[string]string, error) {
	e.poll.Lock()
	defer e.poll.Unlock()
	if time.Since(e.polled) < pollEvery {
		return e.loads, e.finished, nil
	}
	if !e.running() {
		return nil, nil, ErrStopped
	}
	e.limit(ctx)
	loads, err := e.command(ctx, "show dl")
	if err != nil {
		return nil, nil, err
	}
	shared, err := e.command(ctx, "show shared")
	if err != nil {
		return nil, nil, err
	}
	e.loads, e.finished, e.polled = parseDownloads(loads), parseFinished(shared, e.incoming()), time.Now()
	return e.loads, e.finished, nil
}

func (e *Engine) limit(ctx context.Context) {
	e.mu.Lock()
	want, have := e.settings, e.applied
	e.mu.Unlock()
	if want.Down == have.Down && want.Up == have.Up {
		return
	}
	_, down := e.command(ctx, "set bwlimit down "+strconv.FormatInt(kilobytes(want.Down, 1), 10))
	_, up := e.command(ctx, "set bwlimit up "+strconv.FormatInt(kilobytes(want.Up, leastUp), 10))
	if down == nil && up == nil {
		e.mu.Lock()
		e.applied.Down, e.applied.Up = want.Down, want.Up
		e.mu.Unlock()
	}
}

func (e *Engine) Drop(hash string) {
	e.mu.Lock()
	defer e.mu.Unlock()
	if len(hash) != 32 || e.busy[hash] != nil {
		return
	}
	e.gone[hash] = true
	if !e.alive {
		e.purge()
	} else if e.daemon != nil {
		e.cancel(hash)
	}
}

func (e *Engine) cancel(hash string) {
	if e.busy[hash] != nil {
		return
	}
	e.busy[hash] = make(chan struct{})
	go func() {
		defer e.free(hash)
		_, _ = e.command(context.Background(), "cancel "+hash)
	}()
}

func (e *Engine) hold(ctx context.Context, hash string) error {
	for {
		e.mu.Lock()
		held := e.busy[hash]
		if held == nil {
			e.busy[hash] = make(chan struct{})
			delete(e.gone, hash)
			e.mu.Unlock()
			return nil
		}
		e.mu.Unlock()
		select {
		case <-held:
		case <-ctx.Done():
			return ctx.Err()
		}
	}
}

func (e *Engine) free(hash string) {
	e.mu.Lock()
	defer e.mu.Unlock()
	close(e.busy[hash])
	delete(e.busy, hash)
}

func (e *Engine) purge() {
	if len(e.gone) == 0 {
		return
	}
	temp := filepath.Join(e.dir, "Temp")
	files, _ := os.ReadDir(temp)
	for _, met := range files {
		part, isMet := strings.CutSuffix(met.Name(), ".met")
		if !isMet || !strings.HasSuffix(part, ".part") || !e.gone[partHash(filepath.Join(temp, met.Name()))] {
			continue
		}
		for _, file := range files {
			if name := file.Name(); name == part || strings.HasPrefix(name, part+".") {
				os.Remove(filepath.Join(temp, name))
			}
		}
	}
	clear(e.gone)
}

func partHash(met string) string {
	const dateSize, hashSize = 4, 16
	f, err := os.Open(met)
	if err != nil {
		return ""
	}
	defer f.Close()
	head := make([]byte, 1+dateSize+hashSize)
	if _, err := io.ReadFull(f, head); err != nil {
		return ""
	}
	return hex.EncodeToString(head[1+dateSize:])
}
