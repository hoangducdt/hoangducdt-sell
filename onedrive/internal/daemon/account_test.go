package daemon

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"testing"

	"sell-onedrive/internal/content"
	"sell-onedrive/internal/delta"
	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/graphtest"
	"sell-onedrive/internal/queue"
	"sell-onedrive/internal/remote"
	"sell-onedrive/internal/store"
)

type fixedToken string

func (f fixedToken) Token(context.Context) (string, error) { return string(f), nil }
func (fixedToken) Invalidate(string)                       {}

// a store of the drive "0a1b2c3d4e5f6071" with a file changed here, not sent; me: the drive meID
func accountDaemon(t *testing.T, meID string) (*Daemon, *graphtest.Server, string) {
	t.Helper()
	srv := graphtest.New(t)
	srv.NewDrive(meID)
	a, _ := srv.Issue()
	g := graph.New(graph.Options{BaseURL: srv.GraphURL(), Token: fixedToken(a), NetRetries: -1})
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	c, err := content.New(filepath.Join(t.TempDir(), "cache"), st, g, content.Options{})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(c.Close)
	f := &store.Item{DriveID: "0a1b2c3d4e5f6071", ID: "0a1b2c3d4e5f6071!9", ParentDrive: "0a1b2c3d4e5f6071", ParentID: "0a1b2c3d4e5f6071!2",
		Name: "plan.txt", Size: 4, Dirty: true, Scope: "me"}
	_ = st.Update(ctx, func(tx *store.Tx) error {
		_ = tx.Put(&store.Item{DriveID: "0a1b2c3d4e5f6071", ID: "0a1b2c3d4e5f6071!1", Name: "root", Dir: true, Scope: "me", Inode: store.RootInode})
		_ = tx.Put(&store.Item{DriveID: "0a1b2c3d4e5f6071", ID: "0a1b2c3d4e5f6071!2", ParentDrive: "0a1b2c3d4e5f6071", ParentID: "0a1b2c3d4e5f6071!1", Name: "Work", Dir: true, Scope: "me"})
		_ = tx.Put(f)
		return tx.Enqueue(f.DriveID, f.ID, store.KindUpload)
	})
	_ = os.MkdirAll(filepath.Dir(c.Path(f.DriveID, f.ID)), 0o700)
	_ = os.WriteFile(c.Path(f.DriveID, f.ID), []byte("mine"), 0o600)
	home := t.TempDir()
	d := &Daemon{G: g, S: st, C: c, Mount: filepath.Join(home, "OneDrive"), Home: home, StateDir: t.TempDir(),
		state: StateOK, transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1)}
	return d, srv, home
}

// audit 6.159.10 F-R2-04 / F-09: signed in with another account, the daemon went on with the old one's
// data — its unsent changes sent into the new account, its deleted files and activity shown. It starts
// fresh now: nothing sent, the unsent changes copied out where they can be seen, the store reset at restart.
func TestLoginOtherAccountStartsFresh(t *testing.T) {
	d, srv, home := accountDaemon(t, "00ffee0011223344")
	d.once(ctx)
	if !d.restart {
		t.Fatal("goes on with the old account's data")
	}
	for _, r := range srv.Requests() {
		if r.Method != "GET" {
			t.Fatalf("%s %s: sent into the other account", r.Method, r.Path)
		}
	}
	b, err := os.ReadFile(filepath.Join(d.StateDir, "account-change.json"))
	if err != nil {
		t.Fatal(err)
	}
	var rep struct {
		Unsent string
		Count  int
	}
	_ = json.Unmarshal(b, &rep)
	if got, _ := os.ReadFile(filepath.Join(rep.Unsent, "Work", "plan.txt")); rep.Count != 1 || string(got) != "mine" ||
		filepath.Dir(rep.Unsent) != home {
		t.Fatalf("%+v %q: the unsent change, copied out", rep, got)
	}
	if _, err := os.Stat(filepath.Join(d.StateDir, ResetMarker)); err != nil {
		t.Fatal("no reset at the next start")
	}
	s, _ := d.Status(ctx)
	if ac, _ := s["accountChange"].(map[string]any); ac == nil || ac["count"] != 1 {
		t.Fatalf("%v: told in the status", s["accountChange"])
	}
}

func TestSameAccountKeepsDatabase(t *testing.T) {
	d, _, _ := accountDaemon(t, "0A1B2C3D4E5F6071")
	if changed, err := d.checkAccount(ctx); changed || err != nil {
		t.Fatalf("%v %v", changed, err)
	}
	if _, err := os.Stat(filepath.Join(d.StateDir, ResetMarker)); err == nil {
		t.Fatal("reset")
	}
}

func TestResetIfMarked(t *testing.T) {
	dir := t.TempDir()
	db, cache := filepath.Join(dir, "onedrive.db"), filepath.Join(dir, "cache")
	for _, p := range []string{db, db + "-wal", filepath.Join(cache, "d", "f")} {
		_ = os.MkdirAll(filepath.Dir(p), 0o700)
		_ = os.WriteFile(p, []byte("x"), 0o600)
	}
	if reset, err := ResetIfMarked(dir, db, cache); reset || err != nil {
		t.Fatalf("no marker: %v %v", reset, err)
	}
	if _, err := os.Stat(db); err != nil {
		t.Fatal("dropped with no marker")
	}
	_ = os.WriteFile(filepath.Join(dir, ResetMarker), nil, 0o600)
	if reset, err := ResetIfMarked(dir, db, cache); !reset || err != nil {
		t.Fatalf("%v %v", reset, err)
	}
	for _, p := range []string{db, db + "-wal", cache, filepath.Join(dir, ResetMarker)} {
		if _, err := os.Stat(p); err == nil {
			t.Fatalf("%s left", p)
		}
	}
}

// offlineAccount: a drive whose account can't be asked now (its other calls go through).
type offlineAccount struct{ remote.Drive }

func (offlineAccount) Account(context.Context) (*remote.Account, error) {
	return nil, &remote.NetError{Err: errors.New("dial tcp: i/o timeout")}
}

// audit 6.160.8 R1-07: signed in again — maybe with another account — while the database and queue are the old
// one's, and the account can't be asked now: the queue ran (a deletion by ID could act in the other drive).
// Until the account was seen once since the start, nothing is sent or read; once seen, a moment offline is not
// a stop.
func TestNothingRunsBeforeTheAccountIsKnown(t *testing.T) {
	d, srv, _ := accountDaemon(t, "0A1B2C3D4E5F6071")
	real := d.G
	d.R, d.Y = &queue.Runner{G: d.G, S: d.S, C: d.C}, &delta.Syncer{G: d.G, S: d.S}
	d.G = offlineAccount{real}
	d.R.G, d.Y.G = d.G, d.G
	d.once(ctx)
	for _, r := range srv.Requests() {
		t.Fatalf("%s %s: before the account was known", r.Method, r.Path)
	}
	d.G, d.R.G, d.Y.G = real, real, real
	d.once(ctx) // (seen: the round runs, the change sent)
	sent := len(srv.Requests())
	if sent == 0 {
		t.Fatal("nothing ran with the account known")
	}
	d.G = offlineAccount{real}
	d.R.G, d.Y.G = d.G, d.G
	d.once(ctx)
	if len(srv.Requests()) == sent {
		t.Fatal("a moment offline after the account was seen stopped the round")
	}
}

type lockedAccount struct{ remote.Drive }

func (lockedAccount) Account(context.Context) (*remote.Account, error) {
	return nil, &remote.NetError{Err: remote.ErrKeyringLocked}
}

// audit 6.160.8 R4-F3: the login in a keyring that stays locked (auto-login does not unlock it): shown
// "offline" for ever, the network fine. Its own state, which Settings can explain.
func TestLockedKeyringHasItsOwnState(t *testing.T) {
	d, _, _ := accountDaemon(t, "0A1B2C3D4E5F6071")
	d.G = lockedAccount{d.G}
	d.once(ctx)
	if s, _ := d.Status(ctx); s["state"] != StateLocked {
		t.Fatalf("%v", s["state"])
	}
}

type revokedApp struct{ remote.Drive }

func (revokedApp) Account(context.Context) (*remote.Account, error) {
	return nil, fmt.Errorf("%w: invalid_client", remote.ErrAppRevoked)
}

// audit 6.160.8 R2-02: the application withdrawn — its own state (Settings offers one's own), not "error".
func TestRevokedAppHasItsOwnState(t *testing.T) {
	d, _, _ := accountDaemon(t, "0A1B2C3D4E5F6071")
	d.G = revokedApp{d.G}
	d.once(ctx)
	if s, _ := d.Status(ctx); s["state"] != StateAppRevoked {
		t.Fatalf("%v", s["state"])
	}
}
