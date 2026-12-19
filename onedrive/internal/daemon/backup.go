package daemon

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"sell-onedrive/internal/backup"
)

// Folder backup (6.159.11.8), as OneDrive's own: Desktop / Documents / Pictures move into OneDrive and
// the XDG user folder points there. The folder each pointed to before is kept in backup.json, for "stop".

func (d *Daemon) userDirs() map[string]string {
	return backup.ReadUserDirs(filepath.Join(d.Home, ".config", "user-dirs.dirs"), d.Home)
}

func (d *Daemon) backupFile() string { return filepath.Join(d.StateDir, "backup.json") }

func (d *Daemon) backupOld() map[string]string {
	old := map[string]string{}
	if b, err := os.ReadFile(d.backupFile()); err == nil {
		_ = json.Unmarshal(b, &old)
	}
	return old
}

func (d *Daemon) saveBackupOld(old map[string]string) error {
	b, _ := json.Marshal(old)
	tmp := d.backupFile() + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, d.backupFile())
}

func folderName(key string) string {
	for _, f := range backup.Folders {
		if f.Key == key {
			return f.Name
		}
	}
	return ""
}

// backupStatus: each folder — where it is on this machine (the folder it was, when backed up), its
// OneDrive folder, whether it is backed up, and a move in progress.
func (d *Daemon) backupStatus() (map[string]any, error) {
	dirs, old := d.userDirs(), d.backupOld()
	d.backupMu.Lock()
	defer d.backupMu.Unlock()
	var out []map[string]any
	for _, f := range backup.Folders {
		target := filepath.Join(d.Mount, f.Name)
		on := dirs[f.Key] == target
		local := dirs[f.Key]
		if on {
			local = old[f.Key]
		}
		m := map[string]any{"key": f.Key, "local": local, "target": target, "on": on}
		if r := d.backupRun[f.Key]; r != nil {
			m["moving"] = r
		}
		out = append(out, m)
	}
	return map[string]any{"folders": out}, nil
}

// backupStart moves the folder's files into OneDrive in the background (events "backup"), then points
// the XDG folder there.
func (d *Daemon) backupStart(key string) (map[string]any, error) {
	name := folderName(key)
	if name == "" {
		return nil, fmt.Errorf("%q is not a folder backed up", key)
	}
	src := d.userDirs()[key]
	target := filepath.Join(d.Mount, name)
	if src == "" {
		return nil, fmt.Errorf("%s: no such folder on this machine", key)
	}
	if src == target {
		return map[string]any{"on": true}, nil
	}
	d.backupMu.Lock()
	if d.backupRun == nil {
		d.backupRun = map[string]map[string]any{}
	}
	if r := d.backupRun[key]; r != nil && r["error"] == nil {
		d.backupMu.Unlock()
		return map[string]any{"moving": true}, nil
	}
	d.backupRun[key] = map[string]any{"done": 0, "total": 0}
	d.backupMu.Unlock()
	go func() {
		err := d.backupMove(key, src, target)
		d.backupMu.Lock()
		if err != nil {
			d.backupRun[key] = map[string]any{"error": err.Error()}
		} else {
			delete(d.backupRun, key)
		}
		d.backupMu.Unlock()
		ev := map[string]any{"key": key, "done": true}
		if err != nil {
			ev["error"] = err.Error()
		}
		d.publish("backup", ev)
	}()
	return map[string]any{"moving": true}, nil
}

func (d *Daemon) backupMove(key, src, target string) error {
	if err := os.MkdirAll(target, 0o755); err != nil {
		return err
	}
	_, err := backup.Move(context.Background(), src, target, d.Host, func(done, total int) {
		d.backupMu.Lock()
		d.backupRun[key] = map[string]any{"done": done, "total": total}
		d.backupMu.Unlock()
		d.publish("backup", map[string]any{"key": key, "done": done, "total": total})
	})
	if err != nil {
		return err
	}
	// the user's file copied before it changes (the first time only: the one from before any backup)
	cfg := filepath.Join(d.Home, ".config", "user-dirs.dirs")
	bak := filepath.Join(d.StateDir, "user-dirs.dirs.bak")
	if _, err := os.Stat(bak); errors.Is(err, os.ErrNotExist) {
		if b, err := os.ReadFile(cfg); err == nil {
			if err := os.WriteFile(bak, b, 0o600); err != nil {
				return err
			}
		}
	}
	old := d.backupOld()
	old[key] = src
	if err := d.saveBackupOld(old); err != nil {
		return err
	}
	return d.SetUserDir(key, target)
}

// backupStop points the XDG folder back to the one it was (made again if gone); the files stay in
// OneDrive, as OneDrive's own "stop backup".
func (d *Daemon) backupStop(key string) (map[string]any, error) {
	name := folderName(key)
	if name == "" {
		return nil, fmt.Errorf("%q is not a folder backed up", key)
	}
	old := d.backupOld()
	back := old[key]
	if back == "" {
		back = filepath.Join(d.Home, name)
	}
	if err := os.MkdirAll(back, 0o755); err != nil {
		return nil, err
	}
	if err := d.SetUserDir(key, back); err != nil {
		return nil, err
	}
	delete(old, key)
	return map[string]any{"local": back}, d.saveBackupOld(old)
}
