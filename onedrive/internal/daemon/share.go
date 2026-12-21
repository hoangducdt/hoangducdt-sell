package daemon

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"path/filepath"
	"strings"

	"sell-onedrive/internal/remote"
	"sell-onedrive/internal/store"
)

// ErrUnsupported: this drive has no such thing (sharing links, a recycle bin, versions).
var ErrUnsupported = errors.New("this cloud drive cannot do that")

// itemAt finds the item shown at path (under the mount): a shared folder's link gives its own drive's
// item, so the cloud is asked where the file really lives.
func (d *Daemon) itemAt(ctx context.Context, path string) (at remote.Ref, err error) {
	mount := filepath.Clean(d.Mount)
	p := filepath.Clean(path)
	if path == "" || (p != mount && !strings.HasPrefix(p+"/", mount+"/")) {
		return at, fmt.Errorf("%q is not under %s", path, d.Mount)
	}
	rel := strings.TrimPrefix(strings.TrimPrefix(p, mount), "/")
	err = d.S.View(ctx, func(tx *store.Tx) error {
		cur, err := tx.ByInode(store.RootInode)
		if err != nil || cur == nil {
			return errors.New("the drive is not read yet")
		}
		for _, name := range strings.Split(rel, "/") {
			if name == "" {
				continue
			}
			pd, pid := cur.DriveID, cur.ID
			if cur.RemoteID != "" {
				pd, pid = cur.RemoteDrive, cur.RemoteID
			}
			if cur, err = tx.Child(pd, pid, name); err != nil {
				return err
			}
			if cur == nil {
				return fmt.Errorf("%s: not in %s", path, d.G.Name())
			}
		}
		at = remote.Ref{DriveID: cur.DriveID, ID: cur.ID}
		if cur.RemoteID != "" {
			at = remote.Ref{DriveID: cur.RemoteDrive, ID: cur.RemoteID}
		}
		if cur.IsLocal() {
			return fmt.Errorf("%s: not uploaded yet", path)
		}
		return nil
	})
	return at, err
}

// share makes a link anyone holding it can open (edit: and change), as OneDrive's own Share → Copy link.
func (d *Daemon) share(ctx context.Context, path string, edit bool) (map[string]any, error) {
	sh, ok := d.G.(remote.Sharer)
	if !ok {
		return nil, ErrUnsupported
	}
	at, err := d.itemAt(ctx, path)
	if err != nil {
		return nil, err
	}
	u, err := sh.Share(ctx, at, edit)
	if err != nil {
		return nil, err
	}
	if u, err = webPage(u); err != nil {
		return nil, err
	}
	return map[string]any{"url": u}, nil
}

// web is the item's page on OneDrive (View online; its version history and sharing are there too).
func (d *Daemon) web(ctx context.Context, path string) (map[string]any, error) {
	at, err := d.itemAt(ctx, path)
	if err != nil {
		return nil, err
	}
	u, err := d.G.WebURL(ctx, at)
	if err != nil {
		return nil, err
	}
	if u, err = webPage(u); err != nil {
		return nil, err
	}
	return map[string]any{"url": u}, nil
}

// webPage: a link the server gave, to be opened by the desktop — an https page only (another scheme, a file:///,
// from a server or proxy not to be trusted, is not opened: audit 6.160.8 R2-06)
func webPage(u string) (string, error) {
	p, err := url.Parse(u)
	if err != nil || p.Scheme != "https" || p.Host == "" {
		return "", fmt.Errorf("not a web page: %q", u)
	}
	return u, nil
}
