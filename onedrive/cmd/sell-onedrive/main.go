// Command sell-onedrive is Sell's OneDrive daemon (docs/6.159-onedrive-daemon.md). This first part has the
// login and a status check; the file system, sync and IPC come with the next parts.
//
//	sell-onedrive login      sign in with a device code (prints the code and the page to open)
//	sell-onedrive status     account, drive type and quota, or "need-login" / "offline" (JSON)
//	sell-onedrive sync       bring the local database up to date with the cloud (/delta; reads only)
//	sell-onedrive mount DIR  show the drive at DIR (read-only for now), syncing every minute, until stopped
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
	"sell-onedrive/internal/quickxor"
	"sell-onedrive/internal/store"
)

const usage = `usage: sell-onedrive login | status | sync | mount DIR | logout | quickxor FILE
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
	case "login", "status", "sync", "logout":
	case "mount":
		if len(args) != 2 {
			fmt.Fprint(e.stderr, usage)
			return 2
		}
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
	store := auth.Store{Path: paths.TokenFile()}
	if args[0] == "logout" {
		if err := store.Delete(); err != nil {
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
	src, err := auth.NewSource(flow, store)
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
		return runMount(ctx, c, paths, args[1], e)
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
	printJSON(e.stdout, map[string]any{"state": "ok", "driveType": d.DriveType, "owner": d.Owner.User.DisplayName,
		"quota": map[string]any{"total": d.Quota.Total, "used": d.Quota.Used, "remaining": d.Quota.Remaining, "state": d.Quota.State}})
	return 0
}

// runSync brings the database (state dir, onedrive.db) up to date and prints what changed and what it holds.
func runSync(ctx context.Context, c *graph.Client, paths config.Paths, e env) int {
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
func runMount(ctx context.Context, c *graph.Client, paths config.Paths, dir string, e env) int {
	if p := e.getenv("SELL_ONEDRIVE_CPUPROFILE"); p != "" { // (measuring: go tool pprof <binary> <file>)
		if f, err := os.Create(p); err == nil {
			if pprof.StartCPUProfile(f) == nil {
				defer func() { pprof.StopCPUProfile(); f.Close() }()
			}
		}
	}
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
	server, err := fs.Mount(dir, fsys.Root(), fusefs.Options())
	if err != nil {
		fmt.Fprintln(e.stderr, "mount:", err)
		return 1
	}
	defer server.Unmount()
	fmt.Fprintln(e.stderr, "mounted at", dir)
	y := &delta.Syncer{G: c, S: st, OnCommit: fsys.Invalidate}
	interval := time.Minute
	if e.instant {
		interval = 50 * time.Millisecond
	}
	for {
		var d struct {
			Quota struct{ Total, Used int64 } `json:"quota"`
		}
		if err := c.GetJSON(ctx, "/me/drive", &d); err == nil {
			quota.Store(&[2]int64{d.Quota.Total, d.Quota.Used})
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
