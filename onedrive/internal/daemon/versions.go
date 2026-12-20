package daemon

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"sell-onedrive/internal/remote"
)

// version ids are Graph's ("1.0", "current"…): nothing that could make a path — not "." or ".." either
// (/versions/../content is the file's content: audit 6.159.10 F-R2-11)
var versionID = regexp.MustCompile(`^[A-Za-z0-9_-][A-Za-z0-9._-]{0,63}$`)

// versions lists a file's versions, newest first (the first is the file as it is now), as OneDrive's own
// Version history.
func (d *Daemon) versions(ctx context.Context, path string) (map[string]any, error) {
	dr, ok := d.G.(remote.Versioner)
	if !ok {
		return nil, ErrUnsupported
	}
	at, err := d.itemAt(ctx, path)
	if err != nil {
		return nil, err
	}
	all, err := dr.Versions(ctx, at)
	if err != nil {
		return nil, err
	}
	vs := make([]map[string]any, 0, len(all))
	for _, v := range all {
		vs = append(vs, map[string]any{"id": v.ID, "at": v.MTime.UTC().Format(time.RFC3339), "size": v.Size, "by": v.By})
	}
	return map[string]any{"versions": vs}, nil
}

func (d *Daemon) version(ctx context.Context, path, vid string) (remote.Versioner, remote.Ref, error) {
	dr, ok := d.G.(remote.Versioner)
	if !ok {
		return nil, remote.Ref{}, ErrUnsupported
	}
	if !versionID.MatchString(vid) {
		return nil, remote.Ref{}, fmt.Errorf("%q is not a version", vid)
	}
	at, err := d.itemAt(ctx, path)
	return dr, at, err
}

// openVersion fetches an old version into a copy of its own ("plan (v2.0).md"), for opening: the file
// itself stays as it is. The version is in the name: two opened in the same second never share one
// (audit 6.159.10 F-R2-10); one opened again is the copy already there ("current" alone is fetched again).
func (d *Daemon) openVersion(ctx context.Context, path, vid string) (map[string]any, error) {
	dr, at, err := d.version(ctx, path, vid)
	if err != nil {
		return nil, err
	}
	if d.VersionsDir == "" {
		return nil, errors.New("no folder for versions")
	}
	base := filepath.Base(path)
	ext := filepath.Ext(base)
	file := filepath.Join(d.VersionsDir, fmt.Sprintf("%s (v%s)%s", strings.TrimSuffix(base, ext), vid, ext))
	if i, err := os.Stat(file); err == nil && i.Mode().IsRegular() && vid != "current" {
		now := time.Now()
		_ = os.Chtimes(file, now, now) // (kept another day)
		return map[string]any{"file": file}, nil
	}
	body, err := dr.OpenVersion(ctx, at, vid)
	if err != nil {
		return nil, err
	}
	defer body.Close()
	if err := os.MkdirAll(d.VersionsDir, 0o700); err != nil {
		return nil, err
	}
	d.tidyVersions()
	f, err := os.CreateTemp(d.VersionsDir, ".part-*") // (each its own: two at once never write one)
	if err != nil {
		return nil, err
	}
	_, down := d.G.Limits()
	_, err = io.Copy(f, down.Reader(ctx, body))
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		err = os.Rename(f.Name(), file)
	}
	if err != nil {
		_ = os.Remove(f.Name())
		return nil, err
	}
	return map[string]any{"file": file}, nil
}

// tidyVersions removes the copies opened more than a day ago (they are copies; the versions stay on
// OneDrive) — at start and each round, not only when another is opened (audit 6.159.10 F-R2-10).
func (d *Daemon) tidyVersions() {
	if d.VersionsDir == "" {
		return
	}
	old, err := os.ReadDir(d.VersionsDir)
	if err != nil {
		return
	}
	for _, e := range old {
		if i, err := e.Info(); err == nil && time.Since(i.ModTime()) > 24*time.Hour {
			_ = os.Remove(filepath.Join(d.VersionsDir, e.Name()))
		}
	}
}

// restoreVersion makes an old version the file's newest (OneDrive keeps the one it replaces as a
// version too); the next sync brings it here.
func (d *Daemon) restoreVersion(ctx context.Context, path, vid string) (map[string]any, error) {
	dr, at, err := d.version(ctx, path, vid)
	if err != nil {
		return nil, err
	}
	if err := dr.RestoreVersion(ctx, at, vid); err != nil {
		return nil, err
	}
	d.Wake()
	return map[string]any{"restored": vid}, nil
}
