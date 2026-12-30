package torrent

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

var WebSources = []string{
	"https://trackerslist.com/best.txt",
	"https://cdn.jsdelivr.net/gh/XIU2/TrackersListCollection/best.txt",
	"https://ngosang.github.io/trackerslist/trackers_best.txt",
	"https://newtrackon.com/api/stable",
}

const refreshEvery = 24 * time.Hour

func ParseTrackers(text string) []string {
	var out []string
	seen := map[string]bool{}
	for _, t := range strings.Fields(text) {
		if Announce(t) && !seen[t] {
			seen[t] = true
			out = append(out, t)
		}
	}
	return out
}

type Lists struct {
	Dir    string
	Client *http.Client
}

func key(sources []string) string {
	sum := sha256.Sum256([]byte(strings.Join(sources, "\n")))
	return hex.EncodeToString(sum[:8])
}

func (l *Lists) file(source string) string {
	return filepath.Join(l.Dir, "trackers-"+key([]string{source})+".txt")
}

func (l *Lists) stamp() string { return filepath.Join(l.Dir, "trackers.stamp") }

func (l *Lists) Due(sources []string, now time.Time) bool {
	raw, err := os.ReadFile(l.stamp())
	if err != nil {
		return true
	}
	at, sum, ok := strings.Cut(strings.TrimSpace(string(raw)), " ")
	unix, err := strconv.ParseInt(at, 10, 64)
	return !ok || err != nil || sum != key(sources) || now.Sub(time.Unix(unix, 0)) >= refreshEvery
}

func (l *Lists) Refresh(ctx context.Context, sources []string) {
	if os.MkdirAll(l.Dir, 0o700) != nil {
		return
	}
	for _, source := range sources {
		if list := l.fetch(ctx, source); len(list) > 0 {
			_ = write(l.file(source), []byte(strings.Join(list, "\n")+"\n"))
		}
	}
	_ = write(l.stamp(), []byte(strconv.FormatInt(time.Now().Unix(), 10)+" "+key(sources)+"\n"))
}

func (l *Lists) fetch(ctx context.Context, source string) []string {
	if u, err := url.Parse(source); err != nil || u.Scheme != "https" && u.Scheme != "http" {
		return nil
	}
	ctx, stop := context.WithTimeout(ctx, 20*time.Second)
	defer stop()
	r, err := http.NewRequestWithContext(ctx, http.MethodGet, source, nil)
	if err != nil {
		return nil
	}
	r.Header.Set("User-Agent", "sell-get/1")
	resp, err := l.Client.Do(r)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil
	}
	return ParseTrackers(string(raw))
}

func (l *Lists) Merged(sources, own []string) []string {
	var text strings.Builder
	for _, source := range sources {
		raw, _ := os.ReadFile(l.file(source))
		text.Write(raw)
		text.WriteByte('\n')
	}
	text.WriteString(strings.Join(own, "\n"))
	return ParseTrackers(text.String())
}

func write(path string, raw []byte) error {
	f, err := os.CreateTemp(filepath.Dir(path), ".trackers-*")
	if err != nil {
		return err
	}
	_, err = f.Write(raw)
	if e := f.Close(); err == nil {
		err = e
	}
	if err == nil {
		err = os.Rename(f.Name(), path)
	}
	if err != nil {
		os.Remove(f.Name())
	}
	return err
}
