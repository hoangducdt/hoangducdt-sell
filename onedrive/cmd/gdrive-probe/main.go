// Command gdrive-probe proves that the project's Google OAuth client can sign in and read a real Drive,
// before anything of the OneDrive daemon is split for a second provider (docs/6.160.0-google-oauth-app.md).
// A developer's tool: not built nor installed by scripts/onedrive-build.sh. It only reads, and prints
// counts, never names, addresses or tokens.
//
//	gdrive-probe login CLIENT.json  sign in through the browser (the file of a "Desktop app" client), then check
//	gdrive-probe check CLIENT.json  refresh the token and read the Drive; run again 8 days after the login
//	gdrive-probe logout             forget the login on this machine
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"strconv"
	"syscall"
	"time"

	"sell-onedrive/internal/auth"
	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/remote"
)

const usage = "usage: gdrive-probe login CLIENT.json | check CLIENT.json | logout"

// report is what check prints.
type report struct {
	LoginAgeDays float64 `json:"loginAgeDays"` // over 7 with a working refresh: the app is not in Testing
	QuotaLimit   int64   `json:"quotaLimit"`   // 0: unlimited
	QuotaInDrive int64   `json:"quotaInDrive"`
	Changes      int     `json:"changes"`   // since the token asked just before: normally 0
	NextToken    bool    `json:"nextToken"` // changes.list gave a token to go on from
	// the first page of files.list
	Files       int  `json:"files"`
	Folders     int  `json:"folders"`
	WithMD5     int  `json:"withMd5"`
	GoogleDocs  int  `json:"googleDocs"` // Docs, Sheets…: nothing to download
	Shortcuts   int  `json:"shortcuts"`
	SameName    int  `json:"sameName"` // another item of the same folder has the name
	ManyParents int  `json:"manyParents"`
	MoreFiles   bool `json:"moreFiles"`
}

func (g *google) get(ctx context.Context, token, path string, q url.Values, out any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, g.driveURL+path+"?"+q.Encode(), nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	if err := g.do(req, out); err != nil {
		return fmt.Errorf("%s: %w", path, err)
	}
	return nil
}

// check refreshes the saved login (the point of the probe: does the refresh token still work?) and reads.
func (g *google) check(ctx context.Context, s auth.Store) (*report, error) {
	saved, err := s.Load()
	if err != nil {
		return nil, err
	}
	st, err := os.Stat(s.Path)
	if err != nil {
		return nil, err
	}
	t, err := g.auth.Refresh(ctx, saved.RefreshToken)
	var ae *graph.APIError
	if errors.As(err, &ae) && ae.Code == "invalid_grant" {
		return nil, fmt.Errorf("%w: %v", auth.ErrNeedLogin, err)
	}
	if err != nil {
		return nil, err
	}
	// the file is written at login only, so its date is the login's; a rotated refresh token keeps that date
	if t.RefreshToken != "" && t.RefreshToken != saved.RefreshToken {
		if err := s.Save(t); err != nil {
			return nil, err
		}
		if err := os.Chtimes(s.Path, time.Time{}, st.ModTime()); err != nil {
			return nil, err
		}
	}
	r := &report{LoginAgeDays: time.Since(st.ModTime()).Hours() / 24}

	var about struct {
		StorageQuota struct {
			Limit        string `json:"limit"`
			UsageInDrive string `json:"usageInDrive"`
		} `json:"storageQuota"`
	}
	if err := g.get(ctx, t.AccessToken, "/about", url.Values{"fields": {"storageQuota"}}, &about); err != nil {
		return nil, err
	}
	if v := about.StorageQuota.Limit; v != "" {
		if r.QuotaLimit, err = strconv.ParseInt(v, 10, 64); err != nil {
			return nil, err
		}
	}
	if r.QuotaInDrive, err = strconv.ParseInt(about.StorageQuota.UsageInDrive, 10, 64); err != nil {
		return nil, err
	}

	// the order the sync will need: the token first, then the scan, then what changed meanwhile
	var start struct {
		Token string `json:"startPageToken"`
	}
	if err := g.get(ctx, t.AccessToken, "/changes/startPageToken", nil, &start); err != nil {
		return nil, err
	}
	var list struct {
		Next  string `json:"nextPageToken"`
		Files []struct {
			Name    string   `json:"name"`
			Mime    string   `json:"mimeType"`
			MD5     string   `json:"md5Checksum"`
			Parents []string `json:"parents"`
		} `json:"files"`
	}
	if err := g.get(ctx, t.AccessToken, "/files", url.Values{"pageSize": {"1000"}, "q": {"trashed = false and 'me' in owners"},
		"fields": {"nextPageToken,files(name,mimeType,md5Checksum,parents)"}}, &list); err != nil {
		return nil, err
	}
	r.Files, r.MoreFiles = len(list.Files), list.Next != ""
	seen := map[[2]string]bool{}
	for _, f := range list.Files {
		switch {
		case f.Mime == "application/vnd.google-apps.folder":
			r.Folders++
		case f.Mime == "application/vnd.google-apps.shortcut":
			r.Shortcuts++
		case f.MD5 != "":
			r.WithMD5++
		default:
			r.GoogleDocs++
		}
		if len(f.Parents) > 1 {
			r.ManyParents++
		}
		if len(f.Parents) > 0 {
			k := [2]string{f.Parents[0], f.Name}
			if seen[k] {
				r.SameName++
			}
			seen[k] = true
		}
	}
	var changes struct {
		Changes  []json.RawMessage `json:"changes"`
		Next     string            `json:"nextPageToken"`
		NewStart string            `json:"newStartPageToken"`
	}
	if err := g.get(ctx, t.AccessToken, "/changes", url.Values{"pageToken": {start.Token}}, &changes); err != nil {
		return nil, err
	}
	r.Changes, r.NextToken = len(changes.Changes), changes.Next != "" || changes.NewStart != ""
	return r, nil
}

func run(ctx context.Context, args []string, g *google, s auth.Store, open func(string), out io.Writer) error {
	if len(args) == 1 && args[0] == "logout" {
		return s.Delete()
	}
	if len(args) != 2 || (args[0] != "login" && args[0] != "check") {
		return errors.New(usage)
	}
	c, err := auth.LoadGoogleClient(args[1])
	if err != nil {
		return err
	}
	g.auth.Client = c
	if args[0] == "login" {
		lctx, cancel := context.WithTimeout(ctx, 10*time.Minute)
		defer cancel()
		t, err := g.auth.Login(lctx, func(p remote.Prompt) { open(p.URL) })
		if err != nil {
			return err
		}
		if err := s.Save(t); err != nil {
			return err
		}
	}
	r, err := g.check(ctx, s)
	if err != nil {
		return err
	}
	e := json.NewEncoder(out)
	e.SetIndent("", "  ")
	return e.Encode(r)
}

// store: the probe's login, kept as the daemon keeps its own — the refresh token in the keyring, the file only
// saying so (a keyring not working: the file, 0600) — audit 6.160.8 R2-04. `gdrive-probe logout` drops it.
func store(state string) auth.Store {
	return auth.Store{Path: filepath.Join(state, "hoangducdt/gdrive-probe/token.json"),
		Keyring: &auth.SecretTool{Account: "gdrive-probe", Label: "Sell: gdrive-probe"}}
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	state := os.Getenv("XDG_STATE_HOME")
	if state == "" {
		state = filepath.Join(os.Getenv("HOME"), ".local/state")
	}
	hc := &http.Client{Transport: graph.NewTransport(false, false), Timeout: time.Minute}
	g := &google{auth: auth.Google{HTTP: hc}, driveURL: "https://www.googleapis.com/drive/v3", http: hc}
	open := func(u string) {
		fmt.Fprintln(os.Stderr, "Sign in with a Google account on this page:\n"+u)
		if cmd := exec.Command("xdg-open", u); cmd.Start() == nil {
			go func() { _ = cmd.Wait() }()
		}
	}
	s := store(state)
	if err := run(ctx, os.Args[1:], g, s, open, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "gdrive-probe:", err)
		stop()
		os.Exit(1)
	}
}
