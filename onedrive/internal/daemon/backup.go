package daemon

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"syscall"

	"sell-onedrive/internal/backup"
	"sell-onedrive/internal/fusefs"
)

func (d *Daemon) userDirs() map[string]string {
	return backup.ReadUserDirs(d.userDirsFile(), d.Home)
}

func (d *Daemon) userDirsFile() string {
	if d.UserDirsFile != "" {
		return d.UserDirsFile
	}
	return filepath.Join(d.Home, ".config", "user-dirs.dirs")
}

func (d *Daemon) backupFile() string { return filepath.Join(d.StateDir, "backup.json") }

func (d *Daemon) backupOld() map[string]string {
	old := map[string]string{}
	if b, err := os.ReadFile(d.backupFile()); err == nil {
		_ = json.Unmarshal(b, &old)
	}
	return old
}

func (d *Daemon) changeBackupOld(fn func(old map[string]string)) error {
	d.backupFileMu.Lock()
	defer d.backupFileMu.Unlock()
	old := d.backupOld()
	fn(old)
	return d.saveBackupOld(old)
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

func within(dir, p string) bool {
	if dir == "" || p == "" {
		return false
	}
	rel, err := filepath.Rel(dir, p)
	return err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

func (d *Daemon) backupProblem(src string) string {
	switch {
	case src == "":
		return ""
	case within(src, d.Home), within(src, d.StateDir):
		return "holds-home"
	case within(src, d.Mount):
		return "holds-drive"
	case within(d.Mount, src):
		return "inside-drive"
	case onOurMount(src):
		return "other-drive"
	case d.HasUserDirsTool != nil && !d.HasUserDirsTool():
		return "no-tool"
	}
	return ""
}

func onOurMount(p string) bool {
	_, err := syscall.Getxattr(p, fusefs.XattrState, make([]byte, 64))
	return err == nil
}

func (d *Daemon) BackupReconcile() {
	dirs := d.userDirs()
	for key, was := range d.backupOld() {
		name := folderName(key)
		target := filepath.Join(d.Mount, name)
		if name == "" || dirs[key] == target {
			continue
		}
		if cur := dirs[key]; cur != "" && cur != d.Home && cur != was {
			continue
		}
		if err := os.MkdirAll(target, 0o755); err == nil {
			_ = d.SetUserDir(key, target)
		}
	}
}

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
		if p := d.backupProblem(dirs[f.Key]); !on && p != "" {
			m["problem"] = p
		}
		if r := d.backupRun[f.Key]; r != nil {
			m["moving"] = r
		}
		if n := d.backupLeft[f.Key]; n > 0 && on {
			m["left"] = n
		}
		out = append(out, m)
	}
	return map[string]any{"folders": out}, nil
}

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
	if p := d.backupProblem(src); p != "" {
		return nil, fmt.Errorf("%s: %s", key, p)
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
		left, err := d.backupMove(key, src, target)
		d.backupMu.Lock()
		if err != nil {
			d.backupRun[key] = map[string]any{"error": err.Error()}
		} else {
			delete(d.backupRun, key)
			if d.backupLeft == nil {
				d.backupLeft = map[string]int{}
			}
			d.backupLeft[key] = left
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

func (d *Daemon) backupMove(key, src, target string) (int, error) {
	if err := os.MkdirAll(target, 0o755); err != nil {
		return 0, err
	}
	res, err := backup.Move(context.Background(), src, target, d.Host, d.G.Names(), func(done, total int) {
		d.backupMu.Lock()
		d.backupRun[key] = map[string]any{"done": done, "total": total}
		d.backupMu.Unlock()
		d.publish("backup", map[string]any{"key": key, "done": done, "total": total})
	})
	if err != nil {
		return 0, err
	}
	cfg := d.userDirsFile()
	bak := filepath.Join(d.StateDir, "user-dirs.dirs.bak")
	if _, err := os.Stat(bak); errors.Is(err, os.ErrNotExist) {
		if b, err := os.ReadFile(cfg); err == nil {
			if err := os.WriteFile(bak, b, 0o600); err != nil {
				return 0, err
			}
		}
	}
	if err := d.changeBackupOld(func(old map[string]string) { old[key] = src }); err != nil {
		return 0, err
	}
	return len(res.Left), d.SetUserDir(key, target)
}

func (d *Daemon) backupStop(key string) (map[string]any, error) {
	name := folderName(key)
	if name == "" {
		return nil, fmt.Errorf("%q is not a folder backed up", key)
	}
	d.backupMu.Lock()
	r := d.backupRun[key]
	d.backupMu.Unlock()
	if r != nil && r["error"] == nil {
		return nil, fmt.Errorf("%s: its files are being moved; stop it when that ends", key)
	}
	back := d.backupOld()[key]
	if back == "" {
		back = filepath.Join(d.Home, name)
	}
	if err := os.MkdirAll(back, 0o755); err != nil {
		return nil, err
	}
	if err := d.SetUserDir(key, back); err != nil {
		return nil, err
	}
	return map[string]any{"local": back}, d.changeBackupOld(func(old map[string]string) { delete(old, key) })
}

func (d *Daemon) UnbackupAll() error {
	var errs []error
	for key := range d.backupOld() {
		if _, err := d.backupStop(key); err != nil {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}
