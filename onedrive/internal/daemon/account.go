package daemon

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"time"

	"sell-onedrive/internal/content"
	"sell-onedrive/internal/place"
	"sell-onedrive/internal/store"
)

const ResetMarker = "onedrive.db.reset"

const accountReport = "account-change.json"

var ErrAccountChanged = errors.New("signed in with another account: starting fresh")

func (d *Daemon) checkAccount(ctx context.Context) (bool, error) {
	a, err := d.G.Account(ctx)
	if err != nil {
		return false, err
	}
	var root *store.Item
	if err := d.S.View(ctx, func(tx *store.Tx) (err error) { root, err = tx.ByInode(store.RootInode); return }); err != nil {
		return false, err
	}
	if root == nil || a.DriveID == "" || root.DriveID == a.DriveID {
		return false, nil
	}
	return true, d.startFresh(ctx)
}

func (d *Daemon) startFresh(ctx context.Context) error {
	out := filepath.Join(d.Home, d.G.Name()+" "+time.Now().Format("2006-01-02 15.04"))
	n := 0
	err := d.S.View(ctx, func(tx *store.Tx) error {
		items, err := tx.LocalChanges()
		if err != nil {
			return err
		}
		for _, it := range items {
			if it.Dir || it.LocalDeleted || !content.Local(it) {
				continue
			}
			rel := tx.Path(it)
			if rel == "" {
				rel = it.Name
			}
			if err := copyOut(d.C.Path(it.DriveID, it.ID), filepath.Join(out, rel)); err != nil {
				return err
			}
			n++
		}
		return nil
	})
	if err != nil {
		return err
	}
	rep := map[string]any{"at": time.Now().UTC().Format(time.RFC3339), "count": n}
	if n > 0 {
		rep["unsent"] = out
	}
	var back []string
	for key, old := range d.backupOld() {
		if err := os.MkdirAll(old, 0o755); err == nil && d.SetUserDir != nil && d.SetUserDir(key, old) == nil {
			back = append(back, key)
		}
	}
	if len(back) > 0 {
		rep["backups"] = back
		if err := d.changeBackupOld(func(old map[string]string) { clear(old) }); err != nil {
			return err
		}
	}
	b, _ := json.Marshal(rep)
	if err := os.WriteFile(filepath.Join(d.StateDir, accountReport), b, 0o600); err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(d.StateDir, ResetMarker), nil, 0o600); err != nil {
		return err
	}
	d.logf("signed in with another account: %d unsent changes copied to %s; starting fresh", n, out)
	return nil
}

func copyOut(from, to string) error {
	if err := os.MkdirAll(filepath.Dir(to), 0o755); err != nil {
		return err
	}
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	o, err := os.OpenFile(to, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	if _, err := io.Copy(o, in); err != nil {
		o.Close()
		return err
	}
	return o.Close()
}

func (d *Daemon) accountChange() map[string]any {
	b, err := os.ReadFile(filepath.Join(d.StateDir, accountReport))
	if err != nil {
		return nil
	}
	var rep map[string]any
	if json.Unmarshal(b, &rep) != nil {
		return nil
	}
	if c, ok := rep["count"].(float64); ok {
		rep["count"] = int(c)
	}
	return rep
}

func ResetIfMarked(stateDir, db, cacheDir string) (bool, error) {
	if _, err := os.Stat(filepath.Join(stateDir, ResetMarker)); err != nil {
		return false, nil
	}
	for _, p := range []string{db, db + "-wal", db + "-shm"} {
		if err := os.Remove(p); err != nil && !errors.Is(err, os.ErrNotExist) {
			return false, err
		}
	}
	if err := place.RemoveTree(cacheDir); err != nil {
		return false, err
	}
	return true, os.Remove(filepath.Join(stateDir, ResetMarker))
}
