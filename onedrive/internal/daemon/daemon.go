package daemon

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"sell-onedrive/internal/content"
	"sell-onedrive/internal/delta"
	"sell-onedrive/internal/fusefs"
	"sell-onedrive/internal/ipc"
	"sell-onedrive/internal/queue"
	"sell-onedrive/internal/remote"
	"sell-onedrive/internal/store"
)

const (
	StateOK         = "ok"
	StateSyncing    = "syncing"
	StateOffline    = "offline"
	StateNeedLogin  = "need-login"
	StateLocked     = "keyring-locked"
	StateAppRevoked = "app-revoked"
	StateDiskFull   = "disk-full"
	StatePaused     = "paused"
	StateError      = "error"
)

type Daemon struct {
	G                      remote.Drive
	S                      *store.Store
	C                      *content.Cache
	FS                     *fusefs.FS
	R                      *queue.Runner
	Y                      *delta.Syncer
	IPC                    *ipc.Server
	Login                  func(ctx context.Context, show func(remote.Prompt)) error
	Logout                 func() error
	NeedLogin              func() bool
	Mount                  string
	Log                    io.Writer
	FilesDir, FilesProblem string
	VersionsDir            string
	UserDirsFile           string
	Home, StateDir, Host   string
	SetUserDir             func(key, path string) error
	HasUserDirsTool        func() bool
	backupMu               sync.Mutex
	backupFileMu           sync.Mutex
	backupRun              map[string]map[string]any
	backupLeft             map[string]int

	Interval   time.Duration
	Settle     time.Duration
	CacheLimit int64
	KeepGone   time.Duration
	rulesMu    sync.Mutex

	mu          sync.Mutex
	state       string
	lastErr     string
	paused      bool
	pausedBy    string
	cached      int64
	accountSeen bool
	cachedAt    time.Time
	cachedRev   int64
	recent      []map[string]any
	until       time.Time
	owner       string
	quota       [2]int64
	lastSync    time.Time
	transfers   map[string]map[string]any
	wake        chan struct{}

	login       map[string]any
	loggingIn   bool
	loginStop   context.CancelFunc
	loginEnded  bool
	loginResult string
	roundCancel context.CancelFunc
	restart     bool
	again       bool
}

func (d *Daemon) logf(format string, a ...any) {
	if d.Log != nil {
		fmt.Fprintf(d.Log, format+"\n", a...)
	}
}

func (d *Daemon) publish(event string, f map[string]any) {
	if d.IPC != nil {
		d.IPC.Publish(event, f)
	}
}

func (d *Daemon) setState(s, errText string) {
	d.mu.Lock()
	changed := s != d.state || errText != d.lastErr
	d.state, d.lastErr = s, errText
	d.mu.Unlock()
	if changed {
		d.publish("state", map[string]any{"state": s, "error": errText})
	}
}

func (d *Daemon) Wake() {
	select {
	case d.wake <- struct{}{}:
	default:
	}
}

func (d *Daemon) Quota() (int64, int64) {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.quota[0], d.quota[1]
}

func (d *Daemon) Init() {
	d.wake = make(chan struct{}, 1)
	d.transfers = map[string]map[string]any{}
	d.state = StateOK
	if d.Interval <= 0 {
		d.Interval = time.Minute
	}
	if d.Settle <= 0 {
		d.Settle = 2 * time.Second
	}
	d.FS.Changed = d.Wake
	d.FS.Quota = d.Quota
	d.R.OnProgress = d.progress
	if d.IPC != nil {
		d.IPC.Handle = d.handle
	}
}

func (d *Daemon) progress(it *store.Item, kind string, done, total int64) {
	p := d.pathOf(it)
	ev := map[string]any{"path": p, "kind": kind, "done": done, "total": total}
	d.mu.Lock()
	if done >= total {
		delete(d.transfers, p)
		d.recent = append(d.recent, map[string]any{"path": p, "kind": kind, "size": total, "at": time.Now().UTC().Format(time.RFC3339)})
		if len(d.recent) > recentMax {
			d.recent = append(d.recent[:0:0], d.recent[len(d.recent)-recentMax:]...)
		}
	} else {
		d.transfers[p] = ev
	}
	d.mu.Unlock()
	d.publish("transfer", ev)
}

func (d *Daemon) Run(ctx context.Context) error {
	if d.IPC != nil {
		errc := make(chan error, 1)
		go func() { errc <- d.IPC.Serve(ctx) }()
		select {
		case err := <-errc:
			if err != nil {
				return err
			}
		case <-time.After(50 * time.Millisecond):
		}
	}
	if err := d.FS.Recover(ctx); err != nil {
		d.logf("recover: %v", err)
	}
	for {
		d.tidyVersions()
		d.once(ctx)
		if d.restart {
			return ErrAccountChanged
		}
		if d.again {
			d.again = false
			if ctx.Err() != nil {
				return nil
			}
			continue
		}
		select {
		case <-ctx.Done():
			return nil
		case <-time.After(d.Interval):
		case <-d.wake:
			select {
			case <-ctx.Done():
				return nil
			case <-time.After(d.Settle):
			}
		}
	}
}

func (d *Daemon) resumeIfDue(now time.Time) bool {
	d.mu.Lock()
	due := d.paused && !d.until.IsZero() && !now.Before(d.until)
	if due {
		d.paused, d.until, d.pausedBy = false, time.Time{}, ""
	}
	d.mu.Unlock()
	return due
}

func unixOrZero(t time.Time) int64 {
	if t.IsZero() {
		return 0
	}
	return t.Unix()
}

func (d *Daemon) once(ctx context.Context) {
	d.resumeIfDue(time.Now())
	d.mu.Lock()
	paused := d.paused
	d.mu.Unlock()
	if paused {
		d.setState(StatePaused, "")
		return
	}
	if d.NeedLogin != nil && d.NeedLogin() {
		d.setState(StateNeedLogin, "")
		return
	}
	outer := ctx
	ctx, cancel := context.WithCancel(ctx)
	d.mu.Lock()
	d.roundCancel = cancel
	d.mu.Unlock()
	defer func() {
		d.mu.Lock()
		d.roundCancel = nil
		d.mu.Unlock()
		cancel()
	}()
	d.setState(StateSyncing, "")
	changed, err := d.checkAccount(ctx)
	switch {
	case changed:
		d.restart = true
		return
	case err == nil:
		d.mu.Lock()
		d.accountSeen = true
		d.mu.Unlock()
	case errors.Is(err, remote.ErrAppRevoked):
		d.setState(StateAppRevoked, "")
		return
	case !remote.IsOffline(err) && !errors.Is(err, remote.ErrNeedLogin):
		d.setState(StateError, err.Error())
		return
	case !d.seenAccount():
		if errors.Is(err, remote.ErrKeyringLocked) {
			d.setState(StateLocked, "")
		} else if remote.IsOffline(err) {
			d.setState(StateOffline, "")
		}
		return
	}
	qs, qerr := d.R.Run(ctx)
	d.again = qs.Deferred > 0
	if qs != (queue.Stats{}) {
		d.publish("sent", map[string]any{"stats": qs})
		if qs.Uploaded+qs.Created+qs.Moved+qs.Deleted+qs.Conflicts+qs.Failed+qs.Downloaded > 0 {
			d.logf("sent %+v", qs)
		}
	}
	if a, err := d.G.Account(ctx); err == nil {
		d.mu.Lock()
		d.quota, d.owner = [2]int64{a.Total, a.Used}, a.Owner
		d.mu.Unlock()
	}
	limit, keep := d.cacheRules()
	if d.C.GCDue(limit, keep, time.Now()) {
		if freed, err := d.C.GC(ctx, limit, keep, nil); err != nil {
			d.logf("cache: %v", err)
		} else if freed > 0 {
			d.logf("cache: freed %d bytes", freed)
			d.cacheChanged()
		}
	}
	stats, err := d.Y.Sync(ctx)
	if err == nil {
		err = qerr
	}
	switch {
	case outer.Err() != nil:
	case ctx.Err() != nil:
	case errors.Is(err, remote.ErrNeedLogin):
		d.setState(StateNeedLogin, "")
	case errors.Is(err, remote.ErrKeyringLocked):
		d.setState(StateLocked, "")
	case errors.Is(err, remote.ErrAppRevoked):
		d.setState(StateAppRevoked, "")
	case remote.IsOffline(err):
		d.setState(StateOffline, "")
	case err != nil:
		d.setState(failState(err))
		d.logf("sync: %v", err)
	default:
		d.mu.Lock()
		d.lastSync = time.Now()
		d.mu.Unlock()
		d.setState(StateOK, "")
		if stats.Added+stats.Updated+stats.Deleted+stats.Kept+stats.Conflicts > 0 {
			d.publish("synced", map[string]any{"stats": stats})
			d.logf("synced %+v", stats)
		}
	}
}

func (d *Daemon) pathOf(it *store.Item) string {
	var p string
	_ = d.S.View(context.Background(), func(tx *store.Tx) error { p = tx.Path(it); return nil })
	if p == "" {
		return ""
	}
	return filepath.Join(d.Mount, p)
}

func (d *Daemon) Status(ctx context.Context) (map[string]any, error) {
	d.mu.Lock()
	out := map[string]any{"state": d.state, "error": d.lastErr, "paused": d.paused, "pausedBy": d.pausedBy, "pausedUntil": unixOrZero(d.until), "mount": d.Mount,
		"owner": d.owner, "quota": map[string]any{"total": d.quota[0], "used": d.quota[1]}}
	if ac := d.accountChange(); ac != nil {
		out["accountChange"] = ac
	}
	if d.login != nil {
		out["login"] = d.login
	}
	if d.loginResult != "" {
		out["loginResult"] = d.loginResult
	}
	if !d.lastSync.IsZero() {
		out["lastSync"] = d.lastSync.UTC().Format(time.RFC3339)
	}
	var tr []any
	for _, t := range d.transfers {
		tr = append(tr, t)
	}
	d.mu.Unlock()
	out["transfers"] = tr
	out["files"] = map[string]any{"dir": d.FilesDir, "problem": d.FilesProblem}
	rev := d.S.CacheRevision()
	err := d.S.View(ctx, func(tx *store.Tx) error {
		counts, err := tx.QueueCounts()
		if err != nil {
			return err
		}
		fl, err := tx.Failing(50)
		if err != nil {
			return err
		}
		var failed []any
		for _, t := range fl {
			it, _ := tx.Get(t.DriveID, t.ItemID)
			p := ""
			if it != nil {
				p = filepath.Join(d.Mount, tx.Path(it))
			}
			failed = append(failed, map[string]any{"path": p, "kind": t.Kind, "error": t.LastError,
				"attempts": t.Attempts, "nextTry": time.Unix(0, t.NextTry).UTC().Format(time.RFC3339)})
		}
		held, err := tx.Meta(store.MetaDeletesHeld)
		if err != nil {
			return err
		}
		upTo, err := tx.Meta(store.MetaDeletesUpTo)
		if err != nil {
			return err
		}
		out["deletesUpTo"] = upTo
		cached, err := d.cachedBlocks(tx, rev)
		if err != nil {
			return err
		}
		out["queue"], out["failed"], out["deletesHeld"] = counts, failed, held
		limit, _ := d.cacheRules()
		out["cache"] = map[string]any{"blocks": cached, "limit": limit}
		return nil
	})
	return out, err
}

var clock = time.Now

func (d *Daemon) seenAccount() bool {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.accountSeen
}

func (d *Daemon) cachedBlocks(tx *store.Tx, rev int64) (int64, error) {
	d.mu.Lock()
	if !d.cachedAt.IsZero() && (d.cachedRev == rev || clock().Sub(d.cachedAt) < time.Minute) {
		n := d.cached
		d.mu.Unlock()
		return n, nil
	}
	d.mu.Unlock()
	n, err := tx.CachedBlocks()
	if err != nil {
		return 0, err
	}
	d.mu.Lock()
	d.cached, d.cachedAt, d.cachedRev = n, clock(), rev
	d.mu.Unlock()
	return n, nil
}

func (d *Daemon) cacheChanged() {
	d.mu.Lock()
	d.cachedAt = time.Time{}
	d.mu.Unlock()
}

func (d *Daemon) startLogin() (any, error) {
	if d.Login == nil {
		return nil, errors.New("sign-in is not available")
	}
	d.mu.Lock()
	if d.loggingIn {
		c := d.login
		d.mu.Unlock()
		if c == nil {
			return map[string]any{"starting": true}, nil
		}
		return c, nil
	}
	d.loggingIn = true
	d.mu.Unlock()

	got := make(chan map[string]any, 1)
	failed := make(chan error, 1)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
	d.mu.Lock()
	d.loginStop, d.loginEnded = cancel, false
	d.mu.Unlock()
	go func() {
		defer cancel()
		shown := false
		err := d.Login(ctx, func(p remote.Prompt) {
			c := map[string]any{"url": p.URL, "code": p.Code, "expiresIn": p.ExpiresIn}
			d.mu.Lock()
			d.login, shown = c, true
			d.mu.Unlock()
			got <- c
		})
		res := "ok"
		switch {
		case err == nil:
		case errors.Is(err, remote.ErrDeclined):
			res = "declined"
		case errors.Is(err, remote.ErrExpired):
			res = "expired"
		case errors.Is(err, remote.ErrScope):
			res = "scope"
		case remote.IsOffline(err):
			res = "offline"
		default:
			res = "failed"
		}
		if err != nil {
			d.logf("sign-in: %v", err)
		}
		d.mu.Lock()
		ended := d.loginEnded
		if ended {
			res = ""
		}
		d.login, d.loggingIn, d.loginResult, d.loginStop = nil, false, res, nil
		if err == nil {
			d.accountSeen = false
		}
		d.mu.Unlock()
		if !shown {
			failed <- err
			return
		}
		if ended {
			d.publish("login", map[string]any{"result": res})
			return
		}
		d.publish("login", map[string]any{"result": res})
		if err == nil {
			d.Wake()
		}
	}()
	select {
	case c := <-got:
		return c, nil
	case err := <-failed:
		return nil, err
	}
}

func (d *Daemon) cacheRules() (int64, time.Duration) {
	d.rulesMu.Lock()
	defer d.rulesMu.Unlock()
	return d.CacheLimit, d.KeepGone
}

func (d *Daemon) handle(ctx context.Context, r ipc.Request) (any, error) {
	switch r.Cmd {
	case "status":
		return d.Status(ctx)
	case "limit":
		if r.KBps < 0 {
			return nil, fmt.Errorf("limit: %d KB/s", r.KBps)
		}
		switch r.Item {
		case "upload":
			up, _ := d.G.Limits()
			up.Set(r.KBps * 1024)
		case "download":
			_, down := d.G.Limits()
			down.Set(r.KBps * 1024)
		case "cacheGB", "keepDays":
			if r.Value <= 0 {
				return nil, fmt.Errorf("limit: %s %v", r.Item, r.Value)
			}
			d.rulesMu.Lock()
			if r.Item == "cacheGB" {
				d.CacheLimit = int64(r.Value * (1 << 30))
			} else {
				d.KeepGone = time.Duration(r.Value * float64(24*time.Hour))
			}
			d.rulesMu.Unlock()
			return map[string]any{"value": r.Value}, nil
		default:
			return nil, fmt.Errorf("limit: %q is not upload, download, cacheGB or keepDays", r.Item)
		}
		return map[string]any{"kbps": r.KBps}, nil
	case "pause", "resume":
		d.mu.Lock()
		d.paused = r.Cmd == "pause"
		d.until = time.Time{}
		d.pausedBy = ""
		if d.paused {
			d.pausedBy = "user"
			if r.By == "auto" {
				d.pausedBy = "auto"
			}
		}
		if d.paused && r.For > 0 {
			d.until = time.Now().Add(time.Duration(r.For) * time.Second)
			time.AfterFunc(time.Duration(r.For)*time.Second, d.Wake)
		}
		d.mu.Unlock()
		if d.paused {
			d.setState(StatePaused, "")
		} else {
			d.setState(StateSyncing, "")
		}
		d.Wake()
		return map[string]any{"paused": r.Cmd == "pause"}, nil
	case "login":
		return d.startLogin()
	case "loginCancel":
		d.mu.Lock()
		if d.loginStop != nil {
			d.loginEnded = true
			d.loginStop()
		}
		d.mu.Unlock()
		return map[string]any{}, nil
	case "logout":
		if d.Logout == nil {
			return nil, errors.New("sign-out is not available")
		}
		lerr := d.Logout()
		if lerr != nil && (d.NeedLogin == nil || !d.NeedLogin()) {
			return nil, lerr
		}
		d.mu.Lock()
		d.owner, d.quota, d.loginResult, d.accountSeen = "", [2]int64{}, "", false
		if d.roundCancel != nil {
			d.roundCancel()
		}
		d.mu.Unlock()
		if err := d.S.Update(ctx, func(tx *store.Tx) error {
			q, err := tx.Queue()
			if err != nil {
				return err
			}
			for i := range q {
				if q[i].UploadURL != "" {
					q[i].UploadURL, q[i].Offset = "", 0
					if err := tx.UpdateTransfer(&q[i]); err != nil {
						return err
					}
				}
			}
			return nil
		}); err != nil {
			return nil, err
		}
		d.setState(StateNeedLogin, "")
		return map[string]any{}, lerr
	case "sync":
		d.Wake()
		return map[string]any{}, nil
	case "accountChangeSeen":
		if err := os.Remove(filepath.Join(d.StateDir, accountReport)); err != nil && !errors.Is(err, os.ErrNotExist) {
			return nil, err
		}
		return map[string]any{}, nil
	case "retry":
		n := 0
		err := d.S.Update(ctx, func(tx *store.Tx) error {
			q, err := tx.Queue()
			if err != nil {
				return err
			}
			for _, t := range q {
				if t.Attempts > 0 || t.NextTry > 0 {
					t.Attempts, t.NextTry = 0, 0
					n++
					if err := tx.UpdateTransfer(&t); err != nil {
						return err
					}
				}
			}
			return nil
		})
		d.Wake()
		return map[string]any{"retried": n}, err
	case "keepDeletes":
		n, changes, err := queue.KeepDeletes(ctx, d.S)
		if err == nil && d.FS != nil {
			d.FS.Invalidate(changes)
		}
		d.Wake()
		return map[string]any{"kept": n}, err
	case "confirmDeletes":
		upTo, err := strconv.ParseInt(r.Item, 10, 64)
		if err != nil || upTo <= 0 {
			return nil, fmt.Errorf("confirmDeletes: which deletions (item: deletesUpTo)")
		}
		n, err := queue.ConfirmDeletesUpTo(ctx, d.S, upTo)
		d.Wake()
		return map[string]any{"confirmed": n}, err
	case "activity":
		return d.activity(ctx, r.Max)
	case "share", "shareEdit":
		return d.share(ctx, r.Path, r.Cmd == "shareEdit")
	case "web":
		return d.web(ctx, r.Path)
	case "backup":
		return d.backupStatus()
	case "backupStart":
		return d.backupStart(r.Item)
	case "backupStop":
		return d.backupStop(r.Item)
	case "deleted":
		return d.deleted(ctx)
	case "undelete":
		return d.undelete(ctx, r.Item)
	case "versions":
		return d.versions(ctx, r.Path)
	case "openVersion":
		return d.openVersion(ctx, r.Path, r.Version)
	case "restoreVersion":
		return d.restoreVersion(ctx, r.Path, r.Version)
	case "pin", "unpin", "free":
		if r.Path == "" || !strings.HasPrefix(filepath.Clean(r.Path)+"/", filepath.Clean(d.Mount)+"/") {
			return nil, fmt.Errorf("%q is not under %s", r.Path, d.Mount)
		}
		attr, val := fusefs.XattrPinned, "1"
		switch r.Cmd {
		case "unpin":
			val = "0"
		case "free":
			attr, val = fusefs.XattrState, "online"
		}
		err := syscall.Setxattr(r.Path, attr, []byte(val), 0)
		if r.Cmd == "free" {
			d.cacheChanged()
		}
		if errors.Is(err, syscall.EBUSY) {
			return map[string]any{"kept": "files changed here and not uploaded yet"}, nil
		}
		return map[string]any{}, err
	}
	return nil, fmt.Errorf("unknown command %q", r.Cmd)
}

func failState(err error) (string, string) {
	if errors.Is(err, syscall.ENOSPC) || strings.Contains(err.Error(), "database or disk is full") {
		return StateDiskFull, ""
	}
	return StateError, err.Error()
}
