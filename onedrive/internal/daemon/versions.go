package daemon

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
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

var versionID = regexp.MustCompile(`^[A-Za-z0-9_-][A-Za-z0-9._-]{0,63}$`)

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
	key := sha256.Sum256([]byte(at.DriveID + "\x00" + at.ID))
	dir := filepath.Join(d.VersionsDir, hex.EncodeToString(key[:8]))
	file := filepath.Join(dir, fmt.Sprintf("%s (v%s)%s", strings.TrimSuffix(base, ext), vid, ext))
	if i, err := os.Stat(file); err == nil && i.Mode().IsRegular() && vid != "current" {
		now := time.Now()
		_ = os.Chtimes(file, now, now)
		return map[string]any{"file": file}, nil
	}
	body, err := dr.OpenVersion(ctx, at, vid)
	if err != nil {
		return nil, err
	}
	defer body.Close()
	d.tidyVersions()
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	f, err := os.CreateTemp(dir, ".part-*")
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

func (d *Daemon) tidyVersions() {
	if d.VersionsDir == "" {
		return
	}
	dropOlder(d.VersionsDir, 24*time.Hour)
}

func dropOlder(dir string, age time.Duration) {
	old, err := os.ReadDir(dir)
	if err != nil {
		return
	}
	for _, e := range old {
		at := filepath.Join(dir, e.Name())
		if e.IsDir() {
			dropOlder(at, age)
			_ = os.Remove(at)
			continue
		}
		if i, err := e.Info(); err == nil && time.Since(i.ModTime()) > age {
			_ = os.Remove(at)
		}
	}
}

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
