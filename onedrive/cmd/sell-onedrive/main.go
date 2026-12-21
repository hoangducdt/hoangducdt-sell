package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime/debug"
	"runtime/pprof"
	"strconv"
	"syscall"
	"time"

	"github.com/hanwen/go-fuse/v2/fs"
	"sell-onedrive/internal/auth"
	"sell-onedrive/internal/config"
	"sell-onedrive/internal/content"
	"sell-onedrive/internal/daemon"
	"sell-onedrive/internal/delta"
	"sell-onedrive/internal/fusefs"
	"sell-onedrive/internal/gdrive"
	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/ipc"
	"sell-onedrive/internal/place"
	"sell-onedrive/internal/queue"
	"sell-onedrive/internal/quickxor"
	"sell-onedrive/internal/remote"
	"sell-onedrive/internal/store"
)

const usage = `usage: sell-onedrive [--account onedrive|gdrive] login | status | sync | mount [DIR] | folder DIR | confirm-deletes | unbackup | unmount-stale | pin|unpin|free PATH | ctl CMD [PATH] | logout | quickxor FILE | client-check FILE
config (optional): ~/.config/hoangducdt/onedrive.json {"http11": false, "ipv4Only": false, "cacheLimitGB": 20, "keepDeletedDays": 7, "mountDir": "~/OneDrive", "clientId": "<own app registration>"}
  Google Drive: gdrive.json (no clientId); the project's OAuth client, or one's own in gdrive-client.json beside it
`

type env struct {
	getenv    func(string) string
	stdout    io.Writer
	stderr    io.Writer
	authority string
	graphURL  string
	google    googleEnv
	http      *http.Client
	keyring   auth.Keyring
	instant   bool
}

type googleEnv struct{ authURL, tokenURL, api, upload string }

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	os.Exit(run(ctx, os.Args[1:], env{getenv: os.Getenv, stdout: os.Stdout, stderr: os.Stderr}))
}

func run(ctx context.Context, args []string, e env) int {
	account := config.OneDrive
	if len(args) >= 2 && args[0] == "--account" {
		account, args = args[1], args[2:]
	}
	if account != config.OneDrive && account != config.GDrive {
		fmt.Fprint(e.stderr, usage)
		return 2
	}
	if len(args) == 0 {
		fmt.Fprint(e.stderr, usage)
		return 2
	}
	switch args[0] {
	case "quickxor":
		if len(args) != 2 {
			fmt.Fprint(e.stderr, usage)
			return 2
		}
		return hashFile(args[1], e)
	case "login", "status", "sync", "logout", "confirm-deletes", "unbackup", "unmount-stale":
	case "client-check":
		if len(args) != 2 {
			fmt.Fprint(e.stderr, usage)
			return 2
		}
		if _, err := auth.LoadGoogleClient(args[1]); err != nil {
			fmt.Fprintln(e.stderr, err)
			return 1
		}
		return 0
	case "folder":
		if len(args) != 2 {
			fmt.Fprint(e.stderr, usage)
			return 2
		}
		if err := config.SetMountDir(e.getenv, account, args[1]); err != nil {
			fmt.Fprintln(e.stderr, err)
			return 1
		}
		return 0
	case "mount":
		if len(args) > 2 {
			fmt.Fprint(e.stderr, usage)
			return 2
		}
	case "ctl":
		return runCtl(ctx, account, args[1:], e)
	case "pin", "unpin", "free":
		if len(args) != 2 {
			fmt.Fprint(e.stderr, usage)
			return 2
		}
		attr, val := fusefs.XattrPinned, "1"
		switch args[0] {
		case "unpin":
			val = "0"
		case "free":
			attr, val = fusefs.XattrState, "online"
		}
		if _, err := syscall.Getxattr(args[1], fusefs.XattrState, make([]byte, 64)); err != nil {
			fmt.Fprintf(e.stderr, "%s is not on a sell-onedrive mount (%v)\n", args[1], err)
			return 1
		}
		if err := syscall.Setxattr(args[1], attr, []byte(val), 0); err != nil {
			if errors.Is(err, syscall.EBUSY) {
				err = errors.New("freed, except files changed here and not uploaded yet")
			}
			fmt.Fprintln(e.stderr, err)
			return 1
		}
		return 0
	case "-h", "--help", "help":
		fmt.Fprint(e.stdout, usage)
		return 0
	default:
		fmt.Fprint(e.stderr, usage)
		return 2
	}

	paths, err := config.PathsOf(e.getenv, account)
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}
	if args[0] == "unbackup" {
		d := &daemon.Daemon{Home: e.getenv("HOME"), StateDir: paths.StateDir, UserDirsFile: paths.UserDirsFile, SetUserDir: userDirSetter(e.getenv, paths.StateDir)}
		if err := d.UnbackupAll(); err != nil {
			fmt.Fprintln(e.stderr, err)
			return 1
		}
		return 0
	}
	if args[0] == "confirm-deletes" {
		return confirmDeletes(ctx, paths, e)
	}
	if args[0] == "unmount-stale" {
		unmountStale(paths)
		return 0
	}
	tokens := auth.Store{Path: paths.TokenFile(), Warn: func(s string) { fmt.Fprintln(e.stderr, s) }}
	if account == config.GDrive {
		if tokens.Keyring = e.keyring; tokens.Keyring == nil {
			tokens.Keyring = &auth.SecretTool{Account: account, Label: "Sell: Google Drive"}
		}
	}
	if args[0] == "logout" {
		if err := tokens.Delete(); err != nil {
			fmt.Fprintln(e.stderr, err)
			return 1
		}
		return 0
	}
	cfg, err := config.Load(paths.ConfigFile, account)
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		if args[0] == "status" {
			printJSON(e.stdout, map[string]any{"state": "no-config"})
		}
		return 1
	}
	hc := e.http
	if hc == nil {
		hc = &http.Client{Transport: graph.NewTransport(cfg.HTTP11, cfg.IPv4Only)}
	}
	var flow auth.Provider
	if account == config.GDrive {
		client, err := auth.LoadGoogleClient(paths.GoogleClientFile())
		if errors.Is(err, os.ErrNotExist) {
			client, err = auth.DefaultGoogleClient, nil
		}
		if err != nil {
			fmt.Fprintln(e.stderr, err)
			switch args[0] {
			case "status":
				printJSON(e.stdout, map[string]any{"state": "no-config"})
			case "mount":
				return startError(paths, "no-client", paths.GoogleClientFile(), err.Error())
			}
			return 1
		}
		flow = &auth.Google{Client: client, AuthURL: e.google.authURL, TokenURL: e.google.tokenURL, HTTP: hc}
	} else {
		f := &auth.Flow{ClientID: cfg.ClientID, Authority: e.authority, HTTP: hc}
		if e.instant {
			f.Sleep = func(context.Context, time.Duration) error { return nil }
		}
		flow = f
	}
	netRetries := 0
	if e.instant {
		netRetries = -1
	}
	var src *auth.Source
	extendingWhile(e.getenv, 10*time.Second, func() { src, err = auth.NewSource(flow, tokens) })
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}

	if args[0] == "login" {
		err := src.Login(ctx, func(p remote.Prompt) {
			msg := "Open " + p.URL
			if p.Code != "" {
				msg += " and enter the code " + p.Code
			}
			fmt.Fprintln(e.stderr, msg)
		})
		if err != nil {
			fmt.Fprintln(e.stderr, err)
			return 1
		}
		fmt.Fprintln(e.stderr, "Signed in.")
		return 0
	}

	if src.NeedLogin() && args[0] != "mount" {
		printJSON(e.stdout, map[string]any{"state": "need-login"})
		return 3
	}
	var c remote.Drive
	o := graph.Options{BaseURL: e.graphURL, Token: src, HTTPClient: hc, NetRetries: netRetries}
	if account == config.GDrive {
		c = gdrive.New(gdrive.Options{API: e.google.api, Upload: e.google.upload, HTTP: o})
	} else {
		c = graph.New(o)
	}
	up, down := c.Limits()
	up.Set(cfg.UploadKBps * 1024)
	down.Set(cfg.DownloadKBps * 1024)
	if args[0] == "sync" {
		return runSync(ctx, c, paths, e)
	}
	if args[0] == "mount" {
		dir := cfg.Mount(e.getenv("HOME"))
		at := place.Options{Record: paths.PlaceFile(), Default: paths.FilesDir, Mount: dir}
		if len(args) == 2 {
			dir, at.Mount = args[1], ""
		}
		return runMount(ctx, c, account, paths, cfg, dir, at, e, src)
	}
	a, err := c.Account(ctx)
	switch {
	case errors.Is(err, auth.ErrNeedLogin):
		printJSON(e.stdout, map[string]any{"state": "need-login"})
		return 3
	case graph.IsOffline(err):
		printJSON(e.stdout, map[string]any{"state": "offline"})
		return 4
	case err != nil:
		fmt.Fprintln(e.stderr, err)
		printJSON(e.stdout, map[string]any{"state": "error", "error": err.Error()})
		return 1
	}
	out := map[string]any{"state": "ok", "driveType": a.Kind, "owner": a.Owner,
		"quota": map[string]any{"total": a.Total, "used": a.Used, "remaining": a.Remaining, "state": a.State}}
	if db := paths.DBFile(); fileExists(db) {
		if st, err := store.OpenRead(db); err == nil {
			_ = st.View(ctx, func(tx *store.Tx) error {
				q, err := tx.Queue()
				if err != nil {
					return err
				}
				held, err := tx.Meta(store.MetaDeletesHeld)
				out["queued"], out["deletesHeld"] = len(q), held
				return err
			})
			st.Close()
		}
	}
	printJSON(e.stdout, out)
	return 0
}

func runCtl(ctx context.Context, account string, args []string, e env) int {
	if len(args) < 1 || len(args) > 2 {
		fmt.Fprint(e.stderr, usage)
		return 2
	}
	sock, err := ipc.PathOf(e.getenv, account)
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}
	if args[0] == "events" {
		c, err := net.Dial("unix", sock)
		if err != nil {
			fmt.Fprintln(e.stderr, "the daemon is not running:", err)
			return 1
		}
		defer c.Close()
		go func() { <-ctx.Done(); c.Close() }()
		fmt.Fprintln(c, `{"cmd":"subscribe"}`)
		_, _ = io.Copy(e.stdout, c)
		return 0
	}
	r := ipc.Request{Cmd: args[0]}
	if len(args) == 2 {
		r.Path, _ = filepath.Abs(args[1])
	}
	cctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	res, err := ipc.Call(cctx, sock, r)
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}
	fmt.Fprintln(e.stdout, string(res))
	return 0
}

func fileExists(p string) bool { _, err := os.Stat(p); return err == nil }

func confirmDeletes(ctx context.Context, paths config.Paths, e env) int {
	db := paths.DBFile()
	if !fileExists(db) {
		fmt.Fprintln(e.stderr, "nothing synced yet")
		return 1
	}
	st, err := store.Open(db)
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}
	defer st.Close()
	n, err := queue.ConfirmDeletes(ctx, st)
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}
	printJSON(e.stdout, map[string]any{"confirmed": n})
	return 0
}

func lock(paths config.Paths) (*os.File, error) {
	if err := os.MkdirAll(paths.StateDir, 0o700); err != nil {
		return nil, err
	}
	f, err := os.OpenFile(filepath.Join(paths.StateDir, "lock"), os.O_RDWR|os.O_CREATE, 0o600)
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		f.Close()
		return nil, errors.New("another sell-onedrive (sync or mount) is running for this account")
	}
	return f, nil
}

func runSync(ctx context.Context, c remote.Drive, paths config.Paths, e env) int {
	lk, err := lock(paths)
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}
	defer lk.Close()
	st, err := store.Open(paths.DBFile())
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}
	defer st.Close()
	start := time.Now()
	stats, err := (&delta.Syncer{G: c, S: st}).Sync(ctx)
	out := map[string]any{"stats": stats, "seconds": time.Since(start).Seconds()}
	switch {
	case errors.Is(err, auth.ErrNeedLogin):
		printJSON(e.stdout, map[string]any{"state": "need-login"})
		return 3
	case graph.IsOffline(err):
		out["state"] = "offline"
		printJSON(e.stdout, out)
		return 4
	case err != nil:
		fmt.Fprintln(e.stderr, err)
		out["state"], out["error"] = "error", err.Error()
		printJSON(e.stdout, out)
		return 1
	}
	files, folders, bytes, scopes := 0, 0, int64(0), 0
	_ = st.Update(ctx, func(tx *store.Tx) error {
		keys, err := tx.Scopes()
		if err != nil {
			return err
		}
		scopes = len(keys)
		for _, k := range keys {
			items, err := tx.InScope(k)
			if err != nil {
				return err
			}
			for _, it := range items {
				if it.Dir {
					folders++
				} else {
					files++
					bytes += it.Size
				}
			}
		}
		return nil
	})
	out["state"] = "ok"
	out["files"], out["folders"], out["bytes"], out["scopes"] = files, folders, bytes, scopes
	printJSON(e.stdout, out)
	return 0
}

const exitPermanent = 2

const startErrorFile = "start-error.json"

const mountedFile = "mounted"

func unmountStale(paths config.Paths) {
	rec := filepath.Join(paths.StateDir, mountedFile)
	b, err := os.ReadFile(rec)
	if err != nil {
		return
	}
	if dir := string(b); dir != "" {
		if _, err := os.ReadDir(dir); errors.Is(err, syscall.ENOTCONN) {
			_ = exec.Command("fusermount3", "-uz", dir).Run()
		}
	}
	_ = os.Remove(rec)
}

func startError(paths config.Paths, reason, dir, detail string) int {
	b, _ := json.Marshal(map[string]string{"reason": reason, "dir": dir, "detail": detail, "at": time.Now().UTC().Format(time.RFC3339)})
	if err := os.MkdirAll(paths.StateDir, 0o700); err == nil {
		_ = os.WriteFile(filepath.Join(paths.StateDir, startErrorFile), b, 0o600)
	}
	return exitPermanent
}

func placeFiles(ctx context.Context, at place.Options, paths config.Paths, e env) (place.Result, error) {
	at.Unsent = func() (bool, error) {
		if _, err := os.Stat(paths.DBFile()); errors.Is(err, os.ErrNotExist) {
			return false, nil
		}
		st, err := store.Open(paths.DBFile())
		if err != nil {
			return false, err
		}
		defer st.Close()
		var its []*store.Item
		err = st.View(ctx, func(tx *store.Tx) (err error) { its, err = tx.LocalChanges(); return })
		for _, it := range its {
			if !it.Dir {
				return true, err
			}
		}
		return false, err
	}
	var said time.Time
	at.Progress = func(to string, done, total int64) {
		if time.Since(said) < time.Second {
			return
		}
		if said.IsZero() {
			fmt.Fprintf(e.stderr, "moving the files' contents (%d MiB) to %s\n", total>>20, to)
		}
		said = time.Now()
		_ = startError(paths, "moving", to, strconv.FormatInt(100*done/max(total, 1), 10))
	}
	var r place.Result
	var err error
	extendingWhile(e.getenv, 10*time.Second, func() { r, err = place.Open(ctx, at) })
	return r, err
}

const memoryLimit = 256 << 20

func runMount(ctx context.Context, c remote.Drive, account string, paths config.Paths, cfg *config.Config, dir string, at place.Options, e env, src *auth.Source) int {
	if e.getenv("GOMEMLIMIT") == "" {
		debug.SetMemoryLimit(memoryLimit)
		debug.SetGCPercent(50)
	}
	if p := e.getenv("SELL_ONEDRIVE_CPUPROFILE"); p != "" {
		if f, err := os.Create(p); err == nil {
			if pprof.StartCPUProfile(f) == nil {
				defer func() { pprof.StopCPUProfile(); f.Close() }()
			}
		}
	}
	lk, err := lock(paths)
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}
	defer lk.Close()
	if _, err := os.ReadDir(dir); errors.Is(err, syscall.ENOTCONN) {
		_ = exec.Command("fusermount3", "-uz", dir).Run()
	}
	files, err := place.Current(at)
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		if errors.Is(err, place.ErrDisk) {
			return startError(paths, "disk", files, err.Error())
		}
		return startError(paths, "other", files, err.Error())
	}
	inside := place.InsideContents(dir)
	if r, err := filepath.EvalSymlinks(dir); inside == "" && err == nil {
		inside = place.InsideContents(r)
	}
	if inside != "" {
		fmt.Fprintf(e.stderr, "%s is inside a cloud drive's data (%s): choose another folder\n", dir, inside)
		return startError(paths, "inside", dir, inside)
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		fmt.Fprintln(e.stderr, err)
		return startError(paths, "folder", dir, err.Error())
	}
	if ents, err := os.ReadDir(dir); err == nil && len(ents) > 0 {
		fmt.Fprintf(e.stderr, "%s is not empty: move its files elsewhere first\n", dir)
		return startError(paths, "not-empty", dir, "")
	}
	db := paths.DBFile()
	if files == paths.FilesDir {
		if err := content.MoveDir(paths.CacheDir, paths.FilesDir); err != nil {
			fmt.Fprintln(e.stderr, "moving the file contents:", err)
			return 1
		}
	}
	if reset, err := daemon.ResetIfMarked(paths.StateDir, db, files); err != nil {
		fmt.Fprintln(e.stderr, "reset:", err)
		return startError(paths, "other", files, err.Error())
	} else if reset {
		fmt.Fprintln(e.stderr, "another account: starting fresh")
	}
	stored, err := placeFiles(ctx, at, paths, e)
	switch {
	case ctx.Err() != nil:
		_ = os.Remove(filepath.Join(paths.StateDir, startErrorFile))
		return 0
	case errors.Is(err, place.ErrDisk):
		fmt.Fprintln(e.stderr, err)
		return startError(paths, "disk", files, err.Error())
	case err != nil:
		fmt.Fprintln(e.stderr, err)
		return startError(paths, "other", files, err.Error())
	}
	if stored.Left != nil {
		fmt.Fprintf(e.stderr, "the old files' contents are kept for now: %v\n", stored.Left)
	}
	if stored.Problem != "" {
		fmt.Fprintf(e.stderr, "the files' contents stay at %s (%s): %v\n", stored.Dir, stored.Problem, stored.Err)
	}
	st, err := store.Open(db)
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}
	defer st.Close()
	cache, err := content.New(stored.Dir, st, c, content.Options{})
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}
	defer cache.Close()
	fsys := &fusefs.FS{S: st, C: cache, Names: c.Names()}
	host, _ := os.Hostname()
	d := &daemon.Daemon{G: c, S: st, C: cache, FS: fsys,
		R:   &queue.Runner{G: c, S: st, C: cache, Writing: fsys.Writing, OnChange: fsys.Invalidate, Host: host, DownloadBudget: 2 * time.Minute},
		Y:   &delta.Syncer{G: c, S: st, OnCommit: fsys.Invalidate},
		Log: e.stderr, Mount: dir, CacheLimit: cfg.CacheLimit(), KeepGone: cfg.KeepDeleted(), Login: src.Login, Logout: src.Logout, NeedLogin: src.NeedLogin,
		FilesDir: stored.Dir, FilesProblem: stored.Problem,
		VersionsDir: paths.CacheDir + "-versions",
		Home:        e.getenv("HOME"), StateDir: paths.StateDir, Host: host, UserDirsFile: paths.UserDirsFile,
		SetUserDir: userDirSetter(e.getenv, paths.StateDir), HasUserDirsTool: hasUserDirsTool}
	if sock, err := ipc.PathOf(e.getenv, account); err == nil {
		d.IPC = &ipc.Server{Path: sock}
	} else {
		fmt.Fprintln(e.stderr, "no control socket:", err)
	}
	if e.instant {
		d.Interval, d.Settle = 50*time.Millisecond, 10*time.Millisecond
	}
	d.Init()
	server, err := fs.Mount(dir, fsys.Root(), fusefs.Options(account))
	if err != nil {
		fmt.Fprintln(e.stderr, "mount:", err)
		return startError(paths, "mount", dir, err.Error())
	}
	_ = os.Remove(filepath.Join(paths.StateDir, startErrorFile))
	_ = os.WriteFile(filepath.Join(paths.StateDir, mountedFile), []byte(dir), 0o600)
	defer server.Unmount()
	fmt.Fprintln(e.stderr, "mounted at", dir)
	parent := ctx
	ctx, stop := context.WithCancel(ctx)
	defer stop()
	gone := make(chan struct{})
	go func() {
		server.Wait()
		close(gone)
		stop()
	}()
	d.BackupReconcile()
	_ = sdNotify(e.getenv, "READY=1")
	err = d.Run(ctx)
	select {
	case <-gone:
		if parent.Err() == nil {
			fmt.Fprintln(e.stderr, "the drive was taken off: ending (the service mounts it again)")
			return 1
		}
	default:
	}
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		if errors.Is(err, daemon.ErrAccountChanged) {
			return 3
		}
		return 1
	}
	return 0
}

func hashFile(path string, e env) int {
	f, err := os.Open(path)
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}
	defer f.Close()
	h := quickxor.New()
	if _, err := io.Copy(h, f); err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}
	fmt.Fprintln(e.stdout, h.Base64())
	return 0
}

func printJSON(w io.Writer, v any) {
	b, _ := json.Marshal(v)
	fmt.Fprintln(w, string(b))
}

func hasUserDirsTool() bool {
	_, err := exec.LookPath("xdg-user-dirs-update")
	return err == nil
}

func userDirSetter(getenv func(string) string, stateDir string) func(key, path string) error {
	return func(key, path string) error {
		paths, err := config.DefaultPaths(getenv)
		if err != nil {
			return err
		}
		if err := os.MkdirAll(filepath.Dir(stateDir), 0o700); err != nil {
			return err
		}
		lk, err := os.OpenFile(filepath.Join(filepath.Dir(stateDir), "user-dirs.lock"), os.O_RDWR|os.O_CREATE, 0o600)
		if err != nil {
			return err
		}
		defer lk.Close()
		if err := syscall.Flock(int(lk.Fd()), syscall.LOCK_EX); err != nil {
			return err
		}
		file := paths.UserDirsFile
		target, err := filepath.EvalSymlinks(file)
		if errors.Is(err, os.ErrNotExist) {
			if fi, lerr := os.Lstat(file); lerr == nil && fi.Mode()&os.ModeSymlink != 0 {
				return fmt.Errorf("%s points at nothing", file)
			}
			target, err = file, nil
		}
		if err != nil {
			return err
		}
		mode := os.FileMode(0o644)
		if old, err := os.ReadFile(target); err == nil {
			if fi, err := os.Stat(target); err == nil {
				mode = fi.Mode().Perm()
			}
			if err := os.MkdirAll(stateDir, 0o700); err != nil {
				return err
			}
			if err := os.WriteFile(filepath.Join(stateDir, "user-dirs.dirs.prev"), old, 0o600); err != nil {
				return err
			}
		}
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return err
		}
		tmp, err := os.CreateTemp(filepath.Dir(target), ".user-dirs.dirs-*")
		if err != nil {
			return err
		}
		_ = tmp.Close()
		defer os.Remove(tmp.Name())
		cmd := exec.Command("xdg-user-dirs-update", "--dummy-output", tmp.Name(), "--set", key, path)
		cmd.Env = append(os.Environ(), "HOME="+getenv("HOME"), "XDG_CONFIG_HOME="+filepath.Dir(file))
		out, err := cmd.CombinedOutput()
		if err != nil {
			return fmt.Errorf("xdg-user-dirs-update: %v %s", err, out)
		}
		if err := os.Chmod(tmp.Name(), mode); err != nil {
			return err
		}
		return os.Rename(tmp.Name(), target)
	}
}
