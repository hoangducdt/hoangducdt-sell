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

type Paths struct {
	ConfigFile   string
	StateDir     string
	FilesDir     string
	CacheDir     string
	UserDirsFile string
}

func (p Paths) DBFile() string { return filepath.Join(p.StateDir, filepath.Base(p.StateDir)+".db") }

func (p Paths) PlaceFile() string { return filepath.Join(p.StateDir, "files-place.json") }

func (p Paths) GoogleClientFile() string {
	return filepath.Join(filepath.Dir(p.ConfigFile), "gdrive-client.json")
}

func (p Paths) TokenFile() string { return filepath.Join(p.StateDir, "token.json") }

const (
	OneDrive = "onedrive"
	GDrive   = "gdrive"
)

func DefaultPaths(getenv func(string) string) (Paths, error) { return PathsOf(getenv, OneDrive) }

func PathsOf(getenv func(string) string, account string) (Paths, error) {
	home := getenv("HOME")
	base := func(env, fallback string) (string, error) {
		if v := getenv(env); filepath.IsAbs(v) {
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

type Config struct {
	ClientID        string  `json:"clientId"`
	MountDir        string  `json:"mountDir"`
	UploadKBps      int64   `json:"uploadKBps"`
	DownloadKBps    int64   `json:"downloadKBps"`
	HTTP11          bool    `json:"http11"`
	IPv4Only        bool    `json:"ipv4Only"`
	CacheLimitGB    float64 `json:"cacheLimitGB"`
	KeepDeletedDays float64 `json:"keepDeletedDays"`

	dir string
}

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

func (c *Config) CacheLimit() int64 {
	if c.CacheLimitGB <= 0 {
		return 20 << 30
	}
	return int64(c.CacheLimitGB * (1 << 30))
}

func (c *Config) KeepDeleted() time.Duration {
	if c.KeepDeletedDays <= 0 {
		return 7 * 24 * time.Hour
	}
	return time.Duration(c.KeepDeletedDays * float64(24*time.Hour))
}

const DefaultClientID = "f42c52cc-dc2d-4543-a892-6015b7023c46"

var guid = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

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
