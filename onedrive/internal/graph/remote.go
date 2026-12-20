package graph

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"path"
	"strconv"
	"strings"
	"time"

	"sell-onedrive/internal/limit"
	"sell-onedrive/internal/names"
	"sell-onedrive/internal/quickxor"
	"sell-onedrive/internal/remote"
)

// Client is OneDrive as a remote.Drive: everything the daemon knows of Graph's URLs, JSON and statuses.
var (
	_ remote.Drive     = (*Client)(nil)
	_ remote.Sharer    = (*Client)(nil)
	_ remote.Restorer  = (*Client)(nil)
	_ remote.Versioner = (*Client)(nil)
)

// Is tells the statuses a caller acts on by their meaning (errors.Is); the error's text stays Graph's.
func (e *APIError) Is(target error) bool {
	if e.Kind != nil {
		return target == e.Kind
	}
	switch e.Status {
	case http.StatusNotFound:
		return target == remote.ErrNotFound
	case http.StatusConflict:
		return target == remote.ErrNameTaken
	case http.StatusInsufficientStorage:
		return target == remote.ErrFull
	case http.StatusGone:
		return target == remote.ErrResync
	case http.StatusRequestedRangeNotSatisfiable:
		return target == remote.ErrOffset
	}
	return false
}

// sessionErr: an upload session answers 404 or 403 once it expired (6.159.1, trap 5).
func sessionErr(err error) error {
	if s := StatusOf(err); s == http.StatusNotFound || s == http.StatusForbidden {
		return fmt.Errorf("%w: %w", remote.ErrSessionExpired, err)
	}
	return err
}

func itemURL(r remote.Ref) string {
	return "/drives/" + url.PathEscape(r.DriveID) + "/items/" + url.PathEscape(r.ID)
}

// childURL addresses name under parent by path ("…/items/{parent}:/{name}:").
func childURL(parent remote.Ref, name string) string {
	return itemURL(parent) + ":/" + url.PathEscape(name) + ":"
}

// call sends a JSON request (body may be nil) and decodes the answer into out (may be nil).
func (c *Client) call(ctx context.Context, method, u string, body, out any, noAuth bool) error {
	req := &Request{Method: method, URL: u, Header: http.Header{"Accept": {"application/json"}}, NoAuth: noAuth}
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		req.Header.Set("Content-Type", "application/json")
		req.Body = func() (io.Reader, error) { return bytes.NewReader(b), nil }
	}
	resp, err := c.Do(ctx, req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if out != nil {
		if err := json.NewDecoder(resp.Body).Decode(out); err != nil && !errors.Is(err, io.EOF) {
			if noAuth { // (a session's URL carries its token)
				u, _, _ = strings.Cut(u, "?")
			}
			return fmt.Errorf("graph: decode %s %s: %w", method, u, err)
		}
	}
	return nil
}

func (c *Client) callItem(ctx context.Context, method, u string, body any, drive string) (*remote.Item, error) {
	var di DriveItem
	if err := c.call(ctx, method, u, body, &di, false); err != nil {
		return nil, err
	}
	it := di.item(drive)
	return &it, nil
}

// hidden: what the daemon never shows (OneNote notebooks are not files; malware cannot be downloaded).
func (it *DriveItem) hidden() bool {
	if it.Malware != nil || (it.Package != nil && strings.EqualFold(it.Package.Type, "oneNote")) {
		return true
	}
	if it.File != nil {
		switch strings.ToLower(path.Ext(it.Name)) {
		case ".one", ".onetoc2":
			return true
		}
	}
	return false
}

// item: drive is the one it is in when the answer does not say.
func (it *DriveItem) item(drive string) remote.Item {
	id := NormalizeItemID(it.ID)
	if it.ParentReference != nil && it.ParentReference.DriveID != "" {
		drive = NormalizeDriveID(it.ParentReference.DriveID)
	}
	if drive == "" {
		if d, _, ok := strings.Cut(id, "!"); ok {
			drive = d
		}
	}
	out := remote.Item{DriveID: drive, ID: id, Name: it.Name, Size: it.Size, MTime: it.ModTime(), ETag: it.ETag, CTag: it.CTag,
		Hash: it.QuickXorHash(), Dir: it.Folder != nil || it.Root != nil || it.RemoteItem != nil,
		Root: it.Root != nil, Deleted: it.Deleted != nil, Hidden: it.hidden()}
	if it.ParentReference != nil && it.Root == nil {
		if out.ParentID = NormalizeItemID(it.ParentReference.ID); out.ParentID != "" {
			out.ParentDrive = drive
		}
	}
	if ri := it.RemoteItem; ri != nil {
		out.Link.ID = NormalizeItemID(ri.ID)
		if ri.ParentReference != nil {
			out.Link.DriveID = NormalizeDriveID(ri.ParentReference.DriveID)
		}
	}
	return out
}

func (c *Client) Name() string                      { return "OneDrive" }
func (c *Client) Names() remote.Names               { return names.OneDrive{} }
func (c *Client) Limits() (up, down *limit.Limiter) { return c.Upload, c.Download }

func (c *Client) Account(ctx context.Context) (*remote.Account, error) {
	var d struct {
		ID        string `json:"id"`
		DriveType string `json:"driveType"`
		Owner     struct {
			User struct {
				DisplayName string `json:"displayName"`
			} `json:"user"`
		} `json:"owner"`
		Quota struct {
			Total     int64  `json:"total"`
			Used      int64  `json:"used"`
			Remaining int64  `json:"remaining"`
			State     string `json:"state"`
		} `json:"quota"`
	}
	if err := c.GetJSON(ctx, "/me/drive", &d); err != nil {
		return nil, err
	}
	return &remote.Account{DriveID: NormalizeDriveID(d.ID), Kind: d.DriveType, Owner: d.Owner.User.DisplayName,
		Total: d.Quota.Total, Used: d.Quota.Used, Remaining: d.Quota.Remaining, State: d.Quota.State}, nil
}

// Changes is one page of /delta; the cursors are its links.
func (c *Client) Changes(ctx context.Context, s remote.Scope, cursor string) (*remote.Page, error) {
	if cursor == "" {
		cursor = RootDeltaURL
		if s.ItemID != "" {
			cursor = SharedDeltaURL(s.DriveID, s.ItemID)
		}
	}
	p, err := c.Delta(ctx, cursor)
	if err != nil {
		return nil, err
	}
	out := &remote.Page{Items: make([]remote.Item, len(p.Value)), Next: p.NextLink}
	if p.NextLink == "" {
		out.Final = p.DeltaLink
	}
	drive := s.DriveID
	for i := range p.Value {
		out.Items[i] = p.Value[i].item(drive)
		if drive == "" { // (the first item, the root, says which drive it is)
			drive = out.Items[i].DriveID
		}
	}
	return out, nil
}

func (c *Client) Get(ctx context.Context, r remote.Ref) (*remote.Item, error) {
	return c.callItem(ctx, http.MethodGet, itemURL(r), nil, r.DriveID)
}

func (c *Client) Child(ctx context.Context, parent remote.Ref, name string) (*remote.Item, error) {
	return c.callItem(ctx, http.MethodGet, childURL(parent, name), nil, parent.DriveID)
}

func (c *Client) WebURL(ctx context.Context, r remote.Ref) (string, error) {
	var out struct {
		WebURL string `json:"webUrl"`
	}
	if err := c.GetJSON(ctx, itemURL(r)+"?$select=webUrl", &out); err != nil {
		return "", err
	}
	if out.WebURL == "" {
		return "", errors.New("no page in the answer")
	}
	return out.WebURL, nil
}

func (c *Client) Open(ctx context.Context, r remote.Ref, from, to int64) (*remote.Body, error) {
	resp, err := c.Do(ctx, &Request{
		URL:    ContentURL(r.DriveID, r.ID),
		Header: http.Header{"Range": {fmt.Sprintf("bytes=%d-%d", from, to-1)}},
	})
	if err != nil {
		return nil, err
	}
	switch resp.StatusCode {
	case http.StatusPartialContent, http.StatusOK: // (200: the server ignored the range)
		return &remote.Body{ReadCloser: resp.Body, Whole: resp.StatusCode == http.StatusOK}, nil
	}
	resp.Body.Close()
	return nil, fmt.Errorf("graph: download answered %s", resp.Status)
}

type xorHash struct{ *quickxor.Digest }

func (h xorHash) Text() string { return h.Base64() }

func (c *Client) NewHash() remote.Hasher { return xorHash{quickxor.New()} }

func (c *Client) Mkdir(ctx context.Context, parent remote.Ref, name string) (*remote.Item, error) {
	return c.callItem(ctx, http.MethodPost, itemURL(parent)+"/children",
		map[string]any{"name": name, "folder": map[string]any{}, "@microsoft.graph.conflictBehavior": "fail"}, parent.DriveID)
}

func (c *Client) Move(ctx context.Context, r, parent remote.Ref, name string) (*remote.Item, error) {
	return c.callItem(ctx, http.MethodPatch, itemURL(r),
		map[string]any{"name": name, "parentReference": map[string]any{"id": parent.ID}}, r.DriveID)
}

func (c *Client) Delete(ctx context.Context, r remote.Ref) error {
	return c.call(ctx, http.MethodDelete, itemURL(r), nil, nil, false)
}

func fileTime(t time.Time) map[string]any {
	return map[string]any{"lastModifiedDateTime": t.UTC().Format(time.RFC3339Nano)}
}

// PutEmpty: a simple PUT (a session takes no empty file), then its time. Any other file goes through an
// upload session, which takes the file's time when made — a simple PUT then a PATCH of the time made two
// versions on OneDrive for each save.
func (c *Client) PutEmpty(ctx context.Context, t remote.Target) (*remote.Item, error) {
	u, drive := itemURL(t.Item)+"/content", t.Item.DriveID
	if t.Item.ID == "" {
		u, drive = childURL(t.Parent, t.Name)+"/content?@microsoft.graph.conflictBehavior=fail", t.Parent.DriveID
	}
	resp, err := c.Do(ctx, &Request{Method: http.MethodPut, URL: u,
		Header: http.Header{"Content-Type": {"application/octet-stream"}},
		Body:   func() (io.Reader, error) { return c.Upload.Reader(ctx, bytes.NewReader(nil)), nil }})
	if err != nil {
		return nil, err
	}
	var got DriveItem
	err = json.NewDecoder(resp.Body).Decode(&got)
	resp.Body.Close()
	if err != nil {
		return nil, err
	}
	it := got.item(drive)
	// a simple PUT takes the server's time: give it the file's (trap 12)
	if fixed, err := c.callItem(ctx, http.MethodPatch, itemURL(remote.Ref{DriveID: drive, ID: it.ID}),
		map[string]any{"fileSystemInfo": fileTime(t.MTime)}, drive); err == nil && fixed.ID != "" {
		it = *fixed
	}
	return &it, nil
}

// ChunkUnit: Graph takes chunks of a multiple of 320 KiB.
func (c *Client) ChunkUnit() int64 { return 320 << 10 }

func (c *Client) StartUpload(ctx context.Context, t remote.Target) (string, error) {
	u, conflict := itemURL(t.Item)+"/createUploadSession", "replace"
	if t.Item.ID == "" {
		u, conflict = childURL(t.Parent, t.Name)+"/createUploadSession", "fail"
	}
	var s struct {
		UploadURL string `json:"uploadUrl"`
	}
	err := c.call(ctx, http.MethodPost, u, map[string]any{"item": map[string]any{
		"@microsoft.graph.conflictBehavior": conflict,
		"fileSystemInfo":                    fileTime(t.MTime),
	}}, &s, false)
	return s.UploadURL, err
}

func (c *Client) UploadOffset(ctx context.Context, session string) (int64, *remote.Item, error) {
	var status struct {
		NextExpectedRanges []string `json:"nextExpectedRanges"`
	}
	if err := c.call(ctx, http.MethodGet, session, nil, &status, true); err != nil {
		return 0, nil, sessionErr(err)
	}
	if len(status.NextExpectedRanges) == 0 {
		return -1, nil, nil
	}
	start, _, _ := strings.Cut(status.NextExpectedRanges[0], "-")
	off, _ := strconv.ParseInt(start, 10, 64)
	return off, nil, nil
}

func (c *Client) UploadChunk(ctx context.Context, session string, data []byte, off, total int64) (*remote.Item, error) {
	resp, err := c.Do(ctx, &Request{Method: http.MethodPut, URL: session, NoAuth: true,
		Header: http.Header{"Content-Range": {fmt.Sprintf("bytes %d-%d/%d", off, off+int64(len(data))-1, total)}},
		Body:   func() (io.Reader, error) { return c.Upload.Reader(ctx, bytes.NewReader(data)), nil }})
	if err != nil {
		return nil, sessionErr(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusAccepted {
		return nil, nil
	}
	var got DriveItem
	if err := json.NewDecoder(resp.Body).Decode(&got); err != nil {
		return nil, err
	}
	it := got.item("")
	return &it, nil
}

func (c *Client) CancelUpload(ctx context.Context, session string) error {
	return c.call(ctx, http.MethodDelete, session, nil, nil, true)
}

func (c *Client) Share(ctx context.Context, r remote.Ref, edit bool) (string, error) {
	kind := "view"
	if edit {
		kind = "edit"
	}
	var out struct {
		Link struct {
			WebURL string `json:"webUrl"`
		} `json:"link"`
	}
	if err := c.call(ctx, http.MethodPost, itemURL(r)+"/createLink", map[string]string{"type": kind, "scope": "anonymous"}, &out, false); err != nil {
		return "", err
	}
	if out.Link.WebURL == "" {
		return "", errors.New("no link in the answer")
	}
	return out.Link.WebURL, nil
}

// Restore is Graph's restore (OneDrive Personal).
func (c *Client) Restore(ctx context.Context, r remote.Ref) error {
	err := c.call(ctx, http.MethodPost, itemURL(r)+"/restore", struct{}{}, nil, false)
	if StatusOf(err) == http.StatusGone {
		return fmt.Errorf("%w: %w", remote.ErrNotFound, err)
	}
	return err
}

func (c *Client) Versions(ctx context.Context, r remote.Ref) ([]remote.Version, error) {
	var out struct {
		Value []struct {
			ID       string    `json:"id"`
			Modified time.Time `json:"lastModifiedDateTime"`
			Size     int64     `json:"size"`
			By       struct {
				User struct {
					Name string `json:"displayName"`
				} `json:"user"`
			} `json:"lastModifiedBy"`
		} `json:"value"`
	}
	if err := c.GetJSON(ctx, itemURL(r)+"/versions", &out); err != nil {
		return nil, err
	}
	vs := make([]remote.Version, 0, len(out.Value))
	for _, v := range out.Value {
		vs = append(vs, remote.Version{ID: v.ID, MTime: v.Modified, Size: v.Size, By: v.By.User.Name})
	}
	return vs, nil
}

func versionURL(r remote.Ref, version string) string {
	return itemURL(r) + "/versions/" + url.PathEscape(version)
}

func (c *Client) OpenVersion(ctx context.Context, r remote.Ref, version string) (io.ReadCloser, error) {
	resp, err := c.Do(ctx, &Request{URL: versionURL(r, version) + "/content"})
	if err != nil {
		return nil, err
	}
	return resp.Body, nil
}

func (c *Client) RestoreVersion(ctx context.Context, r remote.Ref, version string) error {
	return c.call(ctx, http.MethodPost, versionURL(r, version)+"/restoreVersion", nil, nil, false)
}
