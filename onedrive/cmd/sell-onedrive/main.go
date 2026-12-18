// Command sell-onedrive is Sell's OneDrive daemon (docs/6.159-onedrive-daemon.md). This first part has the
// login and a status check; the file system, sync and IPC come with the next parts.
//
//	sell-onedrive login      sign in with a device code (prints the code and the page to open)
//	sell-onedrive status     account, drive type and quota, or "need-login" / "offline" (JSON)
//	sell-onedrive sync       bring the local database up to date with the cloud (/delta; reads only)
//	sell-onedrive mount DIR  show the drive at DIR (read-only for now), syncing every minute, until stopped
//	sell-onedrive confirm-deletes  let a held mass deletion go to the cloud
//	sell-onedrive pin|unpin|free PATH  always keep here / not any more / only in the cloud (on the mount)
//	sell-onedrive logout     forget the login
//	sell-onedrive quickxor F print the QuickXorHash of file F (as OneDrive reports it)
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"runtime/pprof"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/hanwen/go-fuse/v2/fs"
	"sell-onedrive/internal/auth"

	"sell-onedrive/internal/config"
	"sell-onedrive/internal/content"
	"sell-onedrive/internal/delta"
	"sell-onedrive/internal/fusefs"
	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/queue"
	"sell-onedrive/internal/quickxor"
	"sell-onedrive/internal/store"
)

const usage = `usage: sell-onedrive login | status | sync | mount DIR | confirm-deletes | pin|unpin|free PATH | logout | quickxor FILE
config: ~/.config/hoangducdt/onedrive.json {"clientId": "<Application (client) ID>", "http11": false, "ipv4Only": false}
`

// env lets tests point the daemon at a fake server and a temporary HOME.
type env struct {
	getenv    func(string) string
	stdout    io.Writer
	stderr    io.Writer
	authority string // "" = Microsoft
	graphURL  string // "" = Microsoft Graph
	http      *http.Client
	instant   bool // no real waiting: device-code polls, network retries
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	os.Exit(run(ctx, os.Args[1:], env{getenv: os.Getenv, stdout: os.Stdout, stderr: os.Stderr}))
}

func run(ctx context.Context, args []string, e env) int {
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
	case "login", "status", "sync", "logout", "confirm-deletes":
	case "mount":
		if len(args) != 2 {
			fmt.Fprint(e.stderr, usage)
			return 2
		}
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

	paths, err := config.DefaultPaths(e.getenv)
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}
	if args[0] == "confirm-deletes" {
		return confirmDeletes(ctx, paths, e)
	}
	tokens := auth.Store{Path: paths.TokenFile()}
	if args[0] == "logout" {
		if err := tokens.Delete(); err != nil {
			fmt.Fprintln(e.stderr, err)
			return 1
		}
		return 0
	}
	cfg, err := config.Load(paths.ConfigFile)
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
	flow := &auth.Flow{ClientID: cfg.ClientID, Authority: e.authority, HTTP: hc}
	netRetries := 0 // default
	if e.instant {
		flow.Sleep = func(context.Context, time.Duration) error { return nil }
		netRetries = -1
	}
	src, err := auth.NewSource(flow, tokens)
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}

	if args[0] == "login" {
		err := src.Login(ctx, func(dc *auth.DeviceCode) {
			msg := dc.Message
			if msg == "" {
				msg = fmt.Sprintf("Open %s and enter the code %s", dc.VerificationURI, dc.UserCode)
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

	if src.NeedLogin() {
		printJSON(e.stdout, map[string]any{"state": "need-login"})
		return 3
	}
	c := graph.New(graph.Options{BaseURL: e.graphURL, Token: src, HTTPClient: hc, NetRetries: netRetries})
	if args[0] == "sync" {
		return runSync(ctx, c, paths, e)
	}
	if args[0] == "mount" {
		return runMount(ctx, c, paths, cfg, args[1], e)
	}
	var d struct {
		ID        string `json:"id"`
		DriveType string `json:"driveType"`
		Owner     struct {
			User struct {
				DisplayName string `json:"displayName"`
			} `json:"user"`
		} `json:"owner"`
		Quota struct {
			Total     int64  `json:"total"`
			Used      int64  `json:"used"`
			Remaining int64  `json:"remaining"`
			State     string `json:"state"`
		} `json:"quota"`
	}
	err = c.GetJSON(ctx, "/me/drive", &d)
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
	out := map[string]any{"state": "ok", "driveType": d.DriveType, "owner": d.Owner.User.DisplayName,
		"quota": map[string]any{"total": d.Quota.Total, "used": d.Quota.Used, "remaining": d.Quota.Remaining, "state": d.Quota.State}}
	if db := filepath.Join(paths.StateDir, "onedrive.db"); fileExists(db) {
		if st, err := store.Open(db); err == nil {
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

func fileExists(p string) bool { _, err := os.Stat(p); return err == nil }

// confirmDeletes lets a held mass deletion go (the running daemon sends it at its next run).
func confirmDeletes(ctx context.Context, paths config.Paths, e env) int {
	db := filepath.Join(paths.StateDir, "onedrive.db")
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

// lock takes the daemon's lock in the state dir: two daemons on one database fight over its delta cursor.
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
		return nil, errors.New("another sell-onedrive (sync or mount) is running")
	}
	return f, nil
}

// runSync brings the database (state dir, onedrive.db) up to date and prints what changed and what it holds.
func runSync(ctx context.Context, c *graph.Client, paths config.Paths, e env) int {
	lk, err := lock(paths)
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}
	defer lk.Close()
	st, err := store.Open(filepath.Join(paths.StateDir, "onedrive.db"))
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

// runMount mounts the drive at dir and keeps it in step with the cloud until ctx ends (SIGINT / SIGTERM).
func runMount(ctx context.Context, c *graph.Client, paths config.Paths, cfg *config.Config, dir string, e env) int {
	cfgLimit, cfgKeep := cfg.CacheLimit(), cfg.KeepDeleted()
	if p := e.getenv("SELL_ONEDRIVE_CPUPROFILE"); p != "" { // (measuring: go tool pprof <binary> <file>)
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
	st, err := store.Open(filepath.Join(paths.StateDir, "onedrive.db"))
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}
	defer st.Close()
	cache, err := content.New(paths.CacheDir, st, c, content.Options{})
	if err != nil {
		fmt.Fprintln(e.stderr, err)
		return 1
	}
	defer cache.Close()
	var quota atomic.Pointer[[2]int64]
	fsys := &fusefs.FS{S: st, C: cache, Quota: func() (int64, int64) {
		if q := quota.Load(); q != nil {
			return q[0], q[1]
		}
		return 0, 0
	}}
	wake := make(chan struct{}, 1)
	fsys.Changed = func() {
		select {
		case wake <- struct{}{}:
		default:
		}
	}
	host, _ := os.Hostname()
	runner := &queue.Runner{G: c, S: st, C: cache, Writing: fsys.Writing, OnChange: fsys.Invalidate, Host: host}
	server, err := fs.Mount(dir, fsys.Root(), fusefs.Options())
	if err != nil {
		fmt.Fprintln(e.stderr, "mount:", err)
		return 1
	}
	defer server.Unmount()
	fmt.Fprintln(e.stderr, "mounted at", dir)
	if err := fsys.Recover(ctx); err != nil {
		fmt.Fprintln(e.stderr, "recover:", err)
	}
	y := &delta.Syncer{G: c, S: st, OnCommit: fsys.Invalidate}
	interval, settle := time.Minute, 2*time.Second
	if e.instant {
		interval, settle = 50*time.Millisecond, 10*time.Millisecond
	}
	for {
		// changes made here go up first (a cloud change to the same file is then caught as a conflict)
		qs, qerr := runner.Run(ctx)
		if qerr != nil && !graph.IsOffline(qerr) && ctx.Err() == nil {
			fmt.Fprintln(e.stderr, "queue:", qerr)
		}
		if qs.Uploaded+qs.Created+qs.Moved+qs.Deleted+qs.Conflicts+qs.Failed > 0 {
			b, _ := json.Marshal(qs)
			fmt.Fprintln(e.stderr, "sent", string(b))
		}
		var d struct {
			Quota struct{ Total, Used int64 } `json:"quota"`
		}
		if err := c.GetJSON(ctx, "/me/drive", &d); err == nil {
			quota.Store(&[2]int64{d.Quota.Total, d.Quota.Used})
		}
		if freed, err := cache.GC(ctx, cfgLimit, cfgKeep, nil); err != nil {
			fmt.Fprintln(e.stderr, "cache:", err)
		} else if freed > 0 {
			fmt.Fprintf(e.stderr, "cache: freed %d bytes\n", freed)
		}
		stats, err := y.Sync(ctx)
		switch {
		case ctx.Err() != nil:
			return 0
		case errors.Is(err, auth.ErrNeedLogin):
			fmt.Fprintln(e.stderr, "sign-in needed: sell-onedrive login")
		case graph.IsOffline(err):
			fmt.Fprintln(e.stderr, "offline")
		case err != nil:
			fmt.Fprintln(e.stderr, "sync:", err)
		case stats.Added+stats.Updated+stats.Deleted+stats.Kept > 0:
			b, _ := json.Marshal(stats)
			fmt.Fprintln(e.stderr, "synced", string(b))
		}
		select {
		case <-ctx.Done():
			return 0
		case <-time.After(interval):
		case <-wake: // a change here: let it settle (an editor saves in several steps), then send it
			select {
			case <-ctx.Done():
				return 0
			case <-time.After(settle):
			}
		}
	}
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
