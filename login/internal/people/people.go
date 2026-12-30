package people

import (
	"bufio"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
)

type User struct {
	Name string `json:"name"`
	Full string `json:"full"`
	UID  uint32 `json:"uid"`
	Icon string `json:"icon,omitempty"`
	In   bool   `json:"signedIn"`
}

type Session struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type Files struct {
	Passwd, Shells, LoginDefs string
	Icons, Sessions           []string
}

var System = Files{"/etc/passwd", "/etc/shells", "/etc/login.defs",
	[]string{"/var/lib/sell-login-look/faces", "/var/lib/AccountsService/icons"},
	[]string{"/usr/lib/hoangducdt/login/sessions", "/usr/share/wayland-sessions"}}

func lines(path string) []string {
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer f.Close()
	var out []string
	for s := bufio.NewScanner(f); s.Scan(); {
		out = append(out, strings.TrimRight(s.Text(), "\r"))
	}
	return out
}

func (f Files) limits() (uint64, uint64) {
	low, high := uint64(1000), uint64(60000)
	for _, l := range lines(f.LoginDefs) {
		w := strings.Fields(l)
		if len(w) < 2 {
			continue
		}
		n, err := strconv.ParseUint(w[1], 10, 32)
		if err != nil {
			continue
		}
		switch w[0] {
		case "UID_MIN":
			low = max(n, 1000)
		case "UID_MAX":
			high = n
		}
	}
	return low, high
}

func (f Files) Users() []User {
	shells := map[string]bool{}
	for _, l := range lines(f.Shells) {
		if strings.HasPrefix(l, "/") && !strings.Contains(l, "nologin") {
			shells[strings.TrimSpace(l)] = true
		}
	}
	low, high := f.limits()
	out := []User{}
	for _, l := range lines(f.Passwd) {
		w := strings.Split(l, ":")
		if len(w) != 7 || !shells[w[6]] {
			continue
		}
		uid, err := strconv.ParseUint(w[2], 10, 32)
		if err != nil || uid < low || uid > high {
			continue
		}
		u := User{Name: w[0], UID: uint32(uid), Full: strings.TrimSpace(strings.SplitN(w[4], ",", 2)[0])}
		if u.Full == "" {
			u.Full = u.Name
		}
		for _, dir := range f.Icons {
			icon := filepath.Join(dir, u.Name)
			if filepath.Base(icon) != u.Name {
				continue
			}
			if s, err := os.Stat(icon); err == nil && s.Mode().IsRegular() {
				u.Icon = icon
				break
			}
		}
		out = append(out, u)
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].UID < out[j].UID })
	return out
}

func entry(path string) map[string]string {
	out, inside := map[string]string{}, false
	for _, l := range lines(path) {
		if strings.HasPrefix(l, "[") {
			inside = l == "[Desktop Entry]"
			continue
		}
		if k, v, ok := strings.Cut(l, "="); ok && inside {
			out[strings.TrimSpace(k)] = strings.TrimSpace(v)
		}
	}
	return out
}

func (f Files) List() []Session {
	seen, out := map[string]bool{}, []Session{}
	for _, dir := range f.Sessions {
		found, _ := filepath.Glob(filepath.Join(dir, "*.desktop"))
		sort.Strings(found)
		for _, p := range found {
			id := strings.TrimSuffix(filepath.Base(p), ".desktop")
			if seen[id] {
				continue
			}
			seen[id] = true
			e := entry(p)
			if e["Exec"] == "" || e["Hidden"] == "true" || e["NoDisplay"] == "true" {
				continue
			}
			if try := e["TryExec"]; try != "" {
				if _, err := exec.LookPath(try); err != nil {
					continue
				}
			}
			name := e["Name"]
			if name == "" {
				name = id
			}
			out = append(out, Session{id, name})
		}
	}
	return out
}
