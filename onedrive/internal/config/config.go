// Package config finds the files of an account of the daemon (XDG, under hoangducdt/) and reads its
// ~/.config/hoangducdt/onedrive.json or gdrive.json.
// The client ID is the project's app registration (DefaultClientID, a public client: no secret); a clientId
// in onedrive.json — someone's own registration — wins (docs/6.159.1-onedrive-design.md, section 3).
package config

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

// Paths are the daemon's locations on disk.
type Paths struct {
	ConfigFile string // ~/.config/hoangducdt/onedrive.json
	StateDir   string // ~/.local/state/hoangducdt/onedrive (token, DB)
	// FilesDir: the file contents — among them the only copy of what is not sent yet: never under ~/.cache,
	// which cleaners empty (audit 6.159.10 F-R2-08)
	// — the default: a folder chosen on another disk has them beside it (package place)
	FilesDir string // ~/.local/state/hoangducdt/onedrive/files
	CacheDir string // ~/.cache/hoangducdt/onedrive: where the contents were before (moved from at start)
	// UserDirsFile: the user's XDG folders, where xdg-user-dirs keeps them (audit 6.159.10 R3-8)
	UserDirsFile string // ~/.config/user-dirs.dirs
}

// DBFile is the database.
func (p Paths) DBFile() string { return filepath.Join(p.StateDir, filepath.Base(p.StateDir)+".db") }

// PlaceFile says where the contents are when not in FilesDir (package place).
func (p Paths) PlaceFile() string { return filepath.Join(p.StateDir, "files-place.json") }

// GoogleClientFile is the OAuth client Google Drive signs in with, as the Google Cloud Console gives it.
func (p Paths) GoogleClientFile() string {
	return filepath.Join(filepath.Dir(p.ConfigFile), "gdrive-client.json")
}

// TokenFile is where the login is kept (0600).
func (p Paths) TokenFile() string { return filepath.Join(p.StateDir, "token.json") }

// OneDrive is the name of the OneDrive account's files; each account has a name of its own, and with it its
// own config, token, database, contents and socket (ipc.PathOf).
const (
	OneDrive = "onedrive"
	GDrive   = "gdrive"
)

// DefaultPaths are the OneDrive account's.
func DefaultPaths(getenv func(string) string) (Paths, error) { return PathsOf(getenv, OneDrive) }

// PathsOf follows XDG_CONFIG_HOME / XDG_STATE_HOME / XDG_CACHE_HOME, falling back to HOME.
func PathsOf(getenv func(string) string, account string) (Paths, error) {
	home := getenv("HOME")
	base := func(env, fallback string) (string, error) {
		if v := getenv(env); filepath.IsAbs(v) { // XDG: relative values are ignored
			return v, nil
		}
		if !filepath.IsAbs(home) {
			return "", errors.New("config: HOME is not set")
		}
		return filepath.Join(home, fallback), nil
	}
	cfg, err := base("XDG_CONFIG_HOME", ".config")
	if err != nil {
		return Paths{}, err
	}
	state, _ := base("XDG_STATE_HOME", ".local/state")
	cache, _ := base("XDG_CACHE_HOME", ".cache")
	return Paths{
		ConfigFile:   filepath.Join(cfg, "hoangducdt", account+".json"),
		StateDir:     filepath.Join(state, "hoangducdt", account),
		FilesDir:     filepath.Join(state, "hoangducdt", account, "files"),
		CacheDir:     filepath.Join(cache, "hoangducdt", account),
		UserDirsFile: filepath.Join(cfg, "user-dirs.dirs"),
	}, nil
}

// Config is onedrive.json. Unknown keys are ignored (later parts add their own).
type Config struct {
	ClientID string `json:"clientId"` // Application (client) ID; empty → DefaultClientID
	// MountDir: where the drive shows (chosen in Settings) — "~/…", absolute, or under HOME [~/OneDrive, ~/GoogleDrive]
	MountDir string `json:"mountDir"`
	// UploadKBps / DownloadKBps: speed limits in KB/s, as OneDrive's own (0: none)
	UploadKBps   int64 `json:"uploadKBps"`
	DownloadKBps int64 `json:"downloadKBps"`
	HTTP11       bool  `json:"http11"`   // never use HTTP/2
	IPv4Only     bool  `json:"ipv4Only"` // dial over IPv4 only
	// CacheLimitGB: files not pinned are freed, least recently read first, when together above this [20]
	CacheLimitGB float64 `json:"cacheLimitGB"`
	// KeepDeletedDays: the copy here of a file deleted in the cloud is kept this long [7]
	KeepDeletedDays float64 `json:"keepDeletedDays"`

	dir string // the default folder under HOME
}

// Mount is MountDir as an absolute path.
func (c *Config) Mount(home string) string {
	d := strings.TrimSpace(c.MountDir)
	switch {
	case d == "":
		return filepath.Join(home, c.dir)
	case d == "~" || strings.HasPrefix(d, "~/"):
		return filepath.Join(home, strings.TrimPrefix(d, "~"))
	case filepath.IsAbs(d):
		return filepath.Clean(d)
	}
	return filepath.Join(home, d)
}

// CacheLimit is CacheLimitGB in bytes.
func (c *Config) CacheLimit() int64 {
	if c.CacheLimitGB <= 0 {
		return 20 << 30
	}
	return int64(c.CacheLimitGB * (1 << 30))
}

// KeepDeleted is KeepDeletedDays as a duration.
func (c *Config) KeepDeleted() time.Duration {
	if c.KeepDeletedDays <= 0 {
		return 7 * 24 * time.Hour
	}
	return time.Duration(c.KeepDeletedDays * float64(24*time.Hour))
}

// DefaultClientID is the project's own app registration on Microsoft Entra (personal accounts, public client
// flows: device code, no secret). A public client's ID ships inside every copy of the app and is not a secret;
// it only names the app on Microsoft's consent page. onedrive.json "clientId" overrides it (an own registration).
const DefaultClientID = "f42c52cc-dc2d-4543-a892-6015b7023c46"

var guid = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

// Load reads and checks an account's config file. No file, or no clientId in it: the defaults (DefaultClientID).
func Load(path, account string) (*Config, error) {
	c := Config{dir: map[string]string{OneDrive: "OneDrive", GDrive: "GoogleDrive"}[account]}
	b, err := os.ReadFile(path)
	switch {
	case errors.Is(err, os.ErrNotExist):
	case err != nil:
		return nil, err
	default:
		if err := json.Unmarshal(b, &c); err != nil {
			return nil, fmt.Errorf("config: %s: %w", path, err)
		}
	}
	c.ClientID = strings.TrimSpace(c.ClientID)
	if c.ClientID == "" {
		c.ClientID = DefaultClientID
	}
	if !guid.MatchString(c.ClientID) {
		return nil, fmt.Errorf("config: clientId %q is not a GUID (Application (client) ID in the app registration)", c.ClientID)
	}
	return &c, nil
}
