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

// SetMountDir chooses the folder an account's drive shows in ("" = the default one), as Settings does, before
// the daemon ever ran: written into its config file, the other keys kept. Refused: a folder holding files, one
// that holds the home folder, and one in (or around) the other account's drive.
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
		if err := json.Unmarshal(b, &keys); err != nil || keys == nil { // (not written over: the user's file)
			return fmt.Errorf("config: %s is not a JSON object", p.ConfigFile)
		}
	}
	if dir = strings.TrimSpace(dir); dir == "" {
		delete(keys, "mountDir")
	} else {
		if !filepath.IsAbs(dir) && !strings.HasPrefix(dir, "~/") {
			return fmt.Errorf("config: %q is not an absolute folder", dir)
		}
		// kept as the folder it really is: a link as its name was refused by fusermount3 (no root), and one
		// mounted went around the checks below (audit 6.160.8.10 F6)
		named := (&Config{MountDir: dir}).Mount(home)
		dir = resolved(named)
		if within(home, dir) || within(resolved(home), dir) {
			return fmt.Errorf("config: %s holds the home folder", dir)
		}
		// in a drive's downloaded files (the other drive's at their default place or on an old disk, a copy
		// being made, its own): a move or reset of those goes through it (audit 6.160.8 N1)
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
			} else if data := place.Beside(od); overlaps(dir, data) { // (audit 6.160.8 R1-03)
				return fmt.Errorf("config: %s is in, or holds, the other drive's downloaded files %s", dir, data)
			}
		}
		var now *Config
		if now, err = Load(p.ConfigFile, account); err != nil {
			return err
		}
		if dir != resolved(now.Mount(home)) { // (the one in use now: its files are the drive's)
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
	// (through a symlink, as into the user's dotfiles: the file it points at — the new one made beside it, so
	// the rename stays on one file system; its mode kept — audit 6.160.8 R1-19)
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

// overlaps: a is in b or holds it, as written or once the links on the way are followed (the other drive's
// folder through ~/Data -> /mnt/F: the same folder — audit 6.160.8 R3b-L1).
func overlaps(a, b string) bool {
	ra, rb := resolved(a), resolved(b)
	return within(a, b) || within(b, a) || within(ra, rb) || within(rb, ra)
}

// resolved is p with the links of the part of it that exists followed.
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

// within: p is dir or in it.
func within(p, dir string) bool {
	return p == dir || strings.HasPrefix(p, strings.TrimSuffix(dir, "/")+"/")
}
