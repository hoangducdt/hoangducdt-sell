// Package daemon runs a mounted drive: the loop (send the queue, sync delta, quota, cache limit), its state,
// and the control socket the shell and `sell-onedrive ctl` use (docs/6.159.7-onedrive-ipc.md).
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

// States the daemon reports.
const (
	StateOK         = "ok"
	StateSyncing    = "syncing"
	StateOffline    = "offline"
	StateNeedLogin  = "need-login"
	StateLocked     = "keyring-locked" // the login is in a keyring that cannot be read now (R4-F3)
	StateAppRevoked = "app-revoked"    // the application signing in is no longer accepted (R2-02)
	StateDiskFull   = "disk-full"      // the disk of its store or contents is full (R3c-L4)
	StatePaused     = "paused"
	StateError      = "error"
)

// Daemon is one mounted drive.
type Daemon struct {
	G   remote.Drive
	S   *store.Store
	C   *content.Cache
	FS  *fusefs.FS
	R   *queue.Runner
	Y   *delta.Syncer
	IPC *ipc.Server // nil: no control socket
	// Login runs a sign-in: show gets the page (and code), it returns when done.
	Login func(ctx context.Context, show func(remote.Prompt)) error
	// Logout forgets the saved sign-in (auth.Source.Logout).
	Logout func() error
	// NeedLogin: signed out — no round runs (auth.Source.NeedLogin; nil: taken as signed in).
	NeedLogin func() bool
	Mount     string
	Log       io.Writer
	// FilesDir: where the contents are; FilesProblem: why not on the folder's disk (place.Result)
	FilesDir, FilesProblem string
	// VersionsDir: where an old version opened is put (a copy, the file itself untouched)
	VersionsDir string
	// UserDirsFile: the user's user-dirs.dirs ($XDG_CONFIG_HOME/user-dirs.dirs) [Home/.config/user-dirs.dirs]
	UserDirsFile string
	// folder backup (6.159.11.8): the user's home, where its state is kept, this machine's name (a file
	// whose name OneDrive has already is renamed with it), and how an XDG user folder is set
	Home, StateDir, Host string
	SetUserDir           func(key, path string) error
	HasUserDirsTool      func() bool // what SetUserDir runs is installed (nil: taken as so)
	backupMu             sync.Mutex
	backupFileMu         sync.Mutex                // backup.json read, changed and written as one (changeBackupOld)
	backupRun            map[string]map[string]any // moving now, by key: {done, total} / {error}
	backupLeft           map[string]int            // after a move: files left (names OneDrive refuses), by key

	Interval   time.Duration // between syncs [1 min]
	Settle     time.Duration // after a change here, before sending it [2 s]
	CacheLimit int64         // (read through cacheRules: Settings changes it while running — UX-18)
	KeepGone   time.Duration // (the same)
	rulesMu    sync.Mutex

	mu       sync.Mutex
	state    string
	lastErr  string
	paused   bool
	pausedBy string // "auto" (the shell's auto-pause) / "user"; "" when not paused
	cached   int64  // blocks in the cache, as of cachedAt (cachedBlocks)
	// accountSeen: the account checked once (checkAccount) since the start or the last sign-in / sign-out
	accountSeen bool
	cachedAt    time.Time
	recent      []map[string]any // finished lately, oldest first (at most recentMax)
	until       time.Time        // a pause for a while: when it ends (zero: until resumed)
	owner       string
	quota       [2]int64
	lastSync    time.Time
	transfers   map[string]map[string]any // in progress, by path
	wake        chan struct{}

	login       map[string]any // the sign-in in progress: url, code, expiresIn
	loggingIn   bool
	loginStop   context.CancelFunc // ends the sign-in in progress (loginCancel — R4-F6)
	loginEnded  bool               // it was ended here: no result said
	loginResult string             // the last sign-in: ok / declined / expired / offline / failed
	roundCancel context.CancelFunc // ends the round running (sign-out)
	restart     bool               // another account signed in: Run ends for a fresh start
	again       bool               // pinned downloads left by the round's budget: the next round starts at once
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

// Wake makes the loop run now (a change made here; a command).
func (d *Daemon) Wake() {
	select {
	case d.wake <- struct{}{}:
	default:
	}
}

// Quota is total and used bytes, for statfs.
func (d *Daemon) Quota() (int64, int64) {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.quota[0], d.quota[1]
}

// Init wires the parts together; call it before mounting.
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

// Run serves until ctx ends: the socket, and the loop.
func (d *Daemon) Run(ctx context.Context) error {
	if d.IPC != nil {
		errc := make(chan error, 1)
		go func() { errc <- d.IPC.Serve(ctx) }()
		select {
		case err := <-errc:
			if err != nil {
				return err
			}
		case <-time.After(50 * time.Millisecond): // listening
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
		if d.again { // (downloads left: go on now — the delta ran meanwhile, 6.159.13)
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
		case <-d.wake: // a change here: let it settle (an editor saves in several steps)
			select {
			case <-ctx.Done():
				return nil
			case <-time.After(d.Settle):
			}
		}
	}
}

// resumeIfDue ends a pause for a while once its time has come; true when it did.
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

// once is one round: changes made here go up first (a cloud change to the same file is then caught as a
// conflict), then the cloud's changes come down.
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
	// (signing out ends the round: an upload session open needs no token — audit 6.159.10 F-R2-14)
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
	// another account signed in: nothing of the old one is sent into it (F-R2-04). Not known yet (a moment
	// offline right after a sign-in): nothing runs — the queue's operations by ID could act in another drive
	// (audit 6.160.8 R1-07); seen once since the start, a moment offline is not a stop.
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
	if freed, err := d.C.GC(ctx, limit, keep, nil); err != nil {
		d.logf("cache: %v", err)
	} else if freed > 0 {
		d.logf("cache: freed %d bytes", freed)
		d.cacheChanged()
	}
	stats, err := d.Y.Sync(ctx)
	if err == nil {
		err = qerr
	}
	switch {
	case outer.Err() != nil:
	case ctx.Err() != nil: // signed out meanwhile (its state is set)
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

// pathOf is an item's path under the mount ("" when it cannot be placed).
func (d *Daemon) pathOf(it *store.Item) string {
	var p string
	_ = d.S.View(context.Background(), func(tx *store.Tx) error { p = tx.Path(it); return nil })
	if p == "" {
		return ""
	}
	return filepath.Join(d.Mount, p)
}

// Status is what `status` answers.
func (d *Daemon) Status(ctx context.Context) (map[string]any, error) {
	d.mu.Lock()
	out := map[string]any{"state": d.state, "error": d.lastErr, "paused": d.paused, "pausedBy": d.pausedBy, "pausedUntil": unixOrZero(d.until), "mount": d.Mount,
		"owner": d.owner, "quota": map[string]any{"total": d.quota[0], "used": d.quota[1]}}
	if ac := d.accountChange(); ac != nil {
		out["accountChange"] = ac // (until seen: accountChangeSeen)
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
		out["deletesUpTo"] = upTo // (what "Delete" lets go: the deletions counted in deletesHeld)
		cached, err := d.cachedBlocks(tx)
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

var clock = time.Now // (tests)

// seenAccount: the account was asked for and matched once since the start or the last sign-in.
func (d *Daemon) seenAccount() bool {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.accountSeen
}

// cachedBlocks: the blocks in the cache, counted again at most every minute, or when it was freed (each
// entry's bitmap is read — too much for each status: audit 6.159.10 P5-3; the shell asks every 15 s, which a
// 10 s life never covered: 6.160.8 P5-1). Files read in between show in the total within the minute.
func (d *Daemon) cachedBlocks(tx *store.Tx) (int64, error) {
	d.mu.Lock()
	if !d.cachedAt.IsZero() && clock().Sub(d.cachedAt) < time.Minute {
		n := d.cached
		d.mu.Unlock()
		return n, nil
	}
	d.mu.Unlock()
	ents, err := tx.CacheEntries()
	if err != nil {
		return 0, err
	}
	var n int64
	for _, e := range ents {
		n += e.Blocks
	}
	d.mu.Lock()
	d.cached, d.cachedAt = n, clock()
	d.mu.Unlock()
	return n, nil
}

// cacheChanged: the cache total is counted again at the next status (space freed: shown at once).
func (d *Daemon) cacheChanged() {
	d.mu.Lock()
	d.cachedAt = time.Time{}
	d.mu.Unlock()
}

// startLogin starts a sign-in (or joins the one running) and answers with the page and the code; the
// result comes as a "login" event {result} and in the status (loginResult). Signed in: the loop runs now.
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
		if ended { // (cancelled here: back to the sign-in row, nothing to tell)
			res = ""
		}
		d.login, d.loggingIn, d.loginResult, d.loginStop = nil, false, res, nil
		if err == nil {
			d.accountSeen = false // (maybe another account: checked again before anything runs)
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

// cacheRules: the cache size (bytes) and how long the copy of a file deleted elsewhere stays
func (d *Daemon) cacheRules() (int64, time.Duration) {
	d.rulesMu.Lock()
	defer d.rulesMu.Unlock()
	return d.CacheLimit, d.KeepGone
}

func (d *Daemon) handle(ctx context.Context, r ipc.Request) (any, error) {
	switch r.Cmd {
	case "status":
		return d.Status(ctx)
	case "limit": // a speed limit from Settings, taken while running (a restart dropped the drive — UX-6)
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
		case "cacheGB", "keepDays": // (the next sync round frees by them)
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
			time.AfterFunc(time.Duration(r.For)*time.Second, d.Wake) // (the round then takes it up again)
		}
		d.mu.Unlock()
		if d.paused {
			d.setState(StatePaused, "") // at once: the shell shows it now, not at the next round
		} else {
			d.setState(StateSyncing, "") // (the same on resume: the round comes after the settle time)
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
		// (signed out here even when the keyring kept its copy: cleared all the same, that said after — R1-17)
		lerr := d.Logout()
		if lerr != nil && (d.NeedLogin == nil || !d.NeedLogin()) { // (not signed out at all)
			return nil, lerr
		}
		d.mu.Lock()
		d.owner, d.quota, d.loginResult, d.accountSeen = "", [2]int64{}, "", false
		if d.roundCancel != nil {
			d.roundCancel()
		}
		d.mu.Unlock()
		// upload sessions open are forgotten: their URLs send with no token (started again once signed in)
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
	case "keepDeletes": // (a held mass deletion kept: the items show again)
		n, changes, err := queue.KeepDeletes(ctx, d.S)
		if err == nil && d.FS != nil {
			d.FS.Invalidate(changes)
		}
		d.Wake()
		return map[string]any{"kept": n}, err
	case "confirmDeletes":
		// only the deletions the user was shown (item: deletesUpTo of the status) — audit 6.159.10 F-R2-02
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

// failState: what a failed round says — a full disk its own state, in words in Settings (the raw SQLite
// "database or disk is full" before: audit 6.160.8 R3c-L4); anything else the error itself
func failState(err error) (string, string) {
	if errors.Is(err, syscall.ENOSPC) || strings.Contains(err.Error(), "database or disk is full") {
		return StateDiskFull, ""
	}
	return StateError, err.Error()
}
