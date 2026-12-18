package daemon

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"path/filepath"
	"strings"

	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/store"
)

// itemAt finds the item shown at path (under the mount): a shared folder's link gives its own drive's
// item, so Graph is asked where the file really lives.
func (d *Daemon) itemAt(ctx context.Context, path string) (drive, id string, err error) {
	mount := filepath.Clean(d.Mount)
	p := filepath.Clean(path)
	if path == "" || (p != mount && !strings.HasPrefix(p+"/", mount+"/")) {
		return "", "", fmt.Errorf("%q is not under %s", path, d.Mount)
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
				return fmt.Errorf("%s: not in OneDrive", path)
			}
		}
		drive, id = cur.DriveID, cur.ID
		if cur.RemoteID != "" {
			drive, id = cur.RemoteDrive, cur.RemoteID
		}
		if cur.IsLocal() {
			return fmt.Errorf("%s: not uploaded yet", path)
		}
		return nil
	})
	return drive, id, err
}

func itemPath(drive, id string) string {
	return "/drives/" + url.PathEscape(drive) + "/items/" + url.PathEscape(id)
}

// share makes a link anyone holding it can open (edit: and change), as OneDrive's own Share → Copy link.
func (d *Daemon) share(ctx context.Context, path string, edit bool) (map[string]any, error) {
	drive, id, err := d.itemAt(ctx, path)
	if err != nil {
		return nil, err
	}
	kind := "view"
	if edit {
		kind = "edit"
	}
	b, _ := json.Marshal(map[string]string{"type": kind, "scope": "anonymous"})
	resp, err := d.G.Do(ctx, &graph.Request{Method: http.MethodPost, URL: itemPath(drive, id) + "/createLink",
		Header: http.Header{"Content-Type": {"application/json"}, "Accept": {"application/json"}},
		Body:   func() (io.Reader, error) { return bytes.NewReader(b), nil }})
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	var out struct {
		Link struct {
			WebURL string `json:"webUrl"`
		} `json:"link"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil || out.Link.WebURL == "" {
		return nil, errors.New("no link in the answer")
	}
	return map[string]any{"url": out.Link.WebURL}, nil
}

// web is the item's page on OneDrive (View online; its version history and sharing are there too).
func (d *Daemon) web(ctx context.Context, path string) (map[string]any, error) {
	drive, id, err := d.itemAt(ctx, path)
	if err != nil {
		return nil, err
	}
	var out struct {
		WebURL string `json:"webUrl"`
	}
	if err := d.G.GetJSON(ctx, itemPath(drive, id)+"?$select=webUrl", &out); err != nil {
		return nil, err
	}
	if out.WebURL == "" {
		return nil, errors.New("no page in the answer")
	}
	return map[string]any{"url": out.WebURL}, nil
}
