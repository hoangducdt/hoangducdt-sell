package config

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"sell-onedrive/internal/place"
)

func SetMountDir(getenv func(string) string, account, dir string) error {
	p, err := PathsOf(getenv, account)
	if err != nil {
		return err
	}
	home := filepath.Clean(getenv("HOME"))
	keys := map[string]json.RawMessage{}
	b, err := os.ReadFile(p.ConfigFile)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if len(strings.TrimSpace(string(b))) > 0 {
		if err := json.Unmarshal(b, &keys); err != nil || keys == nil {
			return fmt.Errorf("config: %s is not a JSON object", p.ConfigFile)
		}
	}
	if dir = strings.TrimSpace(dir); dir == "" {
		delete(keys, "mountDir")
	} else {
		if !filepath.IsAbs(dir) && !strings.HasPrefix(dir, "~/") {
			return fmt.Errorf("config: %q is not an absolute folder", dir)
		}
		named := (&Config{MountDir: dir}).Mount(home)
		dir = resolved(named)
		if within(home, dir) || within(resolved(home), dir) {
			return fmt.Errorf("config: %s holds the home folder", dir)
		}
		if c := place.InsideContents(dir); c != "" || place.InsideContents(named) != "" {
			if c == "" {
				c = place.InsideContents(named)
			}
			return fmt.Errorf("config: %s is inside a drive's downloaded files %s", dir, c)
		}
		other := GDrive
		if account == GDrive {
			other = OneDrive
		}
		op, err := PathsOf(getenv, other)
		if err != nil {
			return err
		}
		if oc, err := Load(op.ConfigFile, other); err == nil {
			if od := oc.Mount(home); overlaps(dir, od) {
				return fmt.Errorf("config: %s is in, or holds, the other drive's folder %s", dir, od)
			} else if data := place.Beside(od); overlaps(dir, data) {
				return fmt.Errorf("config: %s is in, or holds, the other drive's downloaded files %s", dir, data)
			}
		}
		var now *Config
		if now, err = Load(p.ConfigFile, account); err != nil {
			return err
		}
		if dir != resolved(now.Mount(home)) {
			switch ents, err := os.ReadDir(dir); {
			case errors.Is(err, os.ErrNotExist):
			case err != nil:
				return err
			case len(ents) > 0:
				return fmt.Errorf("config: %s is not empty", dir)
			}
		}
		keys["mountDir"], _ = json.Marshal(dir)
	}
	out, err := json.MarshalIndent(keys, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(p.ConfigFile), 0o755); err != nil {
		return err
	}
	to := p.ConfigFile
	if r, err := filepath.EvalSymlinks(to); err == nil {
		to = r
	}
	mode := os.FileMode(0o644)
	if fi, err := os.Stat(to); err == nil {
		mode = fi.Mode().Perm()
	}
	tmp, err := os.CreateTemp(filepath.Dir(to), "."+account+"-*")
	if err != nil {
		return err
	}
	defer func() { _ = os.Remove(tmp.Name()) }()
	_, err = tmp.Write(append(out, '\n'))
	if err := errors.Join(err, tmp.Chmod(mode), tmp.Sync(), tmp.Close()); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), to)
}

func overlaps(a, b string) bool {
	ra, rb := resolved(a), resolved(b)
	return within(a, b) || within(b, a) || within(ra, rb) || within(rb, ra)
}

func resolved(p string) string {
	rest := ""
	for q := filepath.Clean(p); ; q = filepath.Dir(q) {
		if r, err := filepath.EvalSymlinks(q); err == nil {
			return filepath.Join(r, rest)
		}
		if q == filepath.Dir(q) {
			return p
		}
		rest = filepath.Join(filepath.Base(q), rest)
	}
}

func within(p, dir string) bool {
	return p == dir || strings.HasPrefix(p, strings.TrimSuffix(dir, "/")+"/")
}
