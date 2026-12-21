// Package gdrive is Google Drive as a remote.Drive (docs/6.160.4-gdrive-client.md): the user's My Drive.
// Beyond OneDrive's it has to deal with what Drive allows and a file system does not:
//   - two items of one name in a folder: one shows with its ID in the name (names.Distinct);
//   - "/" in names: shown as "∕";
//   - online documents and shortcuts, which have no bytes: shown as small read-only HTML files that open
//     them in the browser (link.go);
//   - uploads that nothing stops from replacing a newer version or making a second file of the name: both
//     are looked at before (StartUpload, UploadChunk).
package gdrive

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
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/limit"
	"sell-onedrive/internal/remote"
)

const (
	defaultAPI    = "https://www.googleapis.com/drive/v3"
	defaultUpload = "https://www.googleapis.com/upload/drive/v3"

	mimePrefix   = "application/vnd.google-apps."
	mimeFolder   = mimePrefix + "folder"
	mimeShortcut = mimePrefix + "shortcut"

	fields = "id,name,mimeType,parents,md5Checksum,size,trashed,version,modifiedTime,capabilities(canEdit)"
)

// Options configures a Client. Zero values: Google.
type Options struct {
	API, Upload string // base URLs
	HTTP        graph.Options
}

// Client is a Google Drive. Safe for concurrent use.
type Client struct {
	h      *graph.Client
	upload string

	mu   sync.Mutex
	root string // the ID of My Drive's root, which names the drive ("": not asked yet)
}

var (
	_ remote.Drive     = (*Client)(nil)
	_ remote.Sharer    = (*Client)(nil)
	_ remote.Restorer  = (*Client)(nil)
	_ remote.Versioner = (*Client)(nil)
)

// New returns a Client on the shared HTTP layer (retries, "slow down", one refresh on 401, speed limits).
func New(o Options) *Client {
	if o.API == "" {
		o.API = defaultAPI
	}
	if o.Upload == "" {
		o.Upload = defaultUpload
	}
	o.HTTP.BaseURL, o.HTTP.ParseError, o.HTTP.Limited = o.API, ParseError, limited
	if o.HTTP.UserAgent == "" {
		o.HTTP.UserAgent = "sell-gdrive"
	}
	return &Client{h: graph.New(o.HTTP), upload: strings.TrimRight(o.Upload, "/")}
}

// ParseError reads Drive's {"error":{"code":403,"message":…,"errors":[{"reason":…,"location":…}]}} and the
// token endpoint's {"error":"invalid_grant","error_description":…}.
func ParseError(status int, body []byte) *graph.APIError {
	var g struct {
		Error struct {
			Message string `json:"message"`
			Errors  []struct {
				Reason   string `json:"reason"`
				Location string `json:"location"`
			} `json:"errors"`
		} `json:"error"`
	}
	if json.Unmarshal(body, &g) != nil {
		e := graph.ParseError(status, body)
		e.Service = "google"
		return e
	}
	e := &graph.APIError{Status: status, Message: g.Error.Message, Service: "google"}
	if len(g.Error.Errors) > 0 {
		e.Code = g.Error.Errors[0].Reason
		switch {
		case e.Code == "storageQuotaExceeded":
			e.Kind = remote.ErrFull
		case status == http.StatusBadRequest && g.Error.Errors[0].Location == "pageToken":
			e.Kind = remote.ErrResync
		}
	}
	return e
}

// limited: Drive says "slow down" with a 403 too.
func limited(e *graph.APIError) bool {
	return e.Status == http.StatusForbidden && (e.Code == "rateLimitExceeded" || e.Code == "userRateLimitExceeded" || e.Code == "sharingRateLimitExceeded")
}

// call sends a JSON request (body may be nil) and decodes the answer into out (may be nil).
func (c *Client) call(ctx context.Context, method, u string, q url.Values, body, out any) error {
	if len(q) > 0 {
		u += "?" + q.Encode()
	}
	req := &graph.Request{Method: method, URL: u, Header: http.Header{"Accept": {"application/json"}}}
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		req.Header.Set("Content-Type", "application/json; charset=UTF-8")
		req.Body = func() (io.Reader, error) { return bytes.NewReader(b), nil }
	}
	resp, err := c.h.Do(ctx, req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if out == nil {
		return nil
	}
	if err := json.NewDecoder(resp.Body).Decode(out); err != nil {
		return fmt.Errorf("google: decode %s: %w", method, err)
	}
	return nil
}

func fileURL(id string) string { return "/files/" + url.PathEscape(id) }

// file is a Drive file or folder.
type file struct {
	ID           string    `json:"id"`
	Name         string    `json:"name"`
	MimeType     string    `json:"mimeType"`
	Parents      []string  `json:"parents"`
	MD5          string    `json:"md5Checksum"`
	Size         string    `json:"size"`
	Trashed      bool      `json:"trashed"`
	Version      string    `json:"version"`
	Modified     time.Time `json:"modifiedTime"`
	Capabilities struct {
		CanEdit *bool `json:"canEdit"`
	} `json:"capabilities"`
}

func (f *file) parent() string {
	if len(f.Parents) == 0 {
		return ""
	}
	return f.Parents[0]
}

// online: no bytes of its own (a document of Google's editors, a shortcut).
func (f *file) online() bool {
	return strings.HasPrefix(f.MimeType, mimePrefix) && f.MimeType != mimeFolder
}

func (c *Client) item(f *file, root string) remote.Item {
	it := remote.Item{DriveID: root, ID: f.ID, Name: f.shown(), MTime: f.Modified, ETag: f.Version,
		Dir: f.MimeType == mimeFolder, Root: f.ID == root, Deleted: f.Trashed}
	switch {
	case it.Dir:
	case f.online():
		b := linkPage(f.ID)
		it.Size, it.Hash, it.CTag, it.ReadOnly = int64(len(b)), hashOf(b), hashOf(b), true
	default:
		// the content tag is the hash: Drive's revision ID changes when the same bytes are sent again
		it.Size, _ = strconv.ParseInt(f.Size, 10, 64)
		it.Hash, it.CTag = f.MD5, f.MD5
		it.ReadOnly = f.Capabilities.CanEdit != nil && !*f.Capabilities.CanEdit
	}
	if !it.Root {
		if it.ParentID = f.parent(); it.ParentID != "" {
			it.ParentDrive = root
		} else if !it.Deleted {
			it.Hidden = true // shared with the user, not put in their drive
		}
	}
	return it
}

// rootID is the ID of My Drive's root.
func (c *Client) rootID(ctx context.Context) (string, error) {
	c.mu.Lock()
	id := c.root
	c.mu.Unlock()
	if id != "" {
		return id, nil
	}
	var f file
	if err := c.call(ctx, http.MethodGet, fileURL("root"), url.Values{"fields": {"id"}}, nil, &f); err != nil {
		return "", err
	}
	if f.ID == "" {
		return "", errors.New("google: My Drive has no ID in the answer")
	}
	c.mu.Lock()
	c.root = f.ID
	c.mu.Unlock()
	return f.ID, nil
}

func (c *Client) fileItem(ctx context.Context, method, u string, q url.Values, body any) (*remote.Item, error) {
	root, err := c.rootID(ctx)
	if err != nil {
		return nil, err
	}
	if q == nil {
		q = url.Values{}
	}
	q.Set("fields", fields)
	var f file
	if err := c.call(ctx, method, u, q, body, &f); err != nil {
		return nil, err
	}
	it := c.item(&f, root)
	return &it, nil
}

func (c *Client) Name() string                      { return "Google Drive" }
func (c *Client) Names() remote.Names               { return rules{} }
func (c *Client) Limits() (up, down *limit.Limiter) { return c.h.Upload, c.h.Download }

// Account also asks the root again: another account may have signed in.
func (c *Client) Account(ctx context.Context) (*remote.Account, error) {
	c.mu.Lock()
	c.root = ""
	c.mu.Unlock()
	root, err := c.rootID(ctx)
	if err != nil {
		return nil, err
	}
	var a struct {
		User struct {
			DisplayName string `json:"displayName"`
		} `json:"user"`
		Quota struct {
			Limit string `json:"limit"` // absent: no limit
			Usage string `json:"usage"` // Gmail and Photos too: what the limit counts
		} `json:"storageQuota"`
	}
	if err := c.call(ctx, http.MethodGet, "/about", url.Values{"fields": {"user(displayName),storageQuota"}}, nil, &a); err != nil {
		return nil, err
	}
	out := &remote.Account{DriveID: root, Kind: "google", Owner: a.User.DisplayName, State: "normal"}
	out.Total, _ = strconv.ParseInt(a.Quota.Limit, 10, 64)
	out.Used, _ = strconv.ParseInt(a.Quota.Usage, 10, 64)
	if out.Total > 0 {
		out.Remaining = max(out.Total-out.Used, 0)
		if out.Remaining == 0 {
			out.State = "exceeded"
		}
	}
	return out, nil
}

// Changes: a cursor is "list:<token>:<page>" while everything there is comes in (files.list), then
// "changes:<token>", the token taken before the listing so that nothing changed during it is missed.
func (c *Client) Changes(ctx context.Context, _ remote.Scope, cursor string) (*remote.Page, error) {
	root, err := c.rootID(ctx)
	if err != nil {
		return nil, err
	}
	if token, ok := strings.CutPrefix(cursor, "changes:"); ok {
		return c.changes(ctx, root, token)
	}
	out := &remote.Page{}
	var token, page string
	if rest, ok := strings.CutPrefix(cursor, "list:"); ok {
		token, page, _ = strings.Cut(rest, ":")
	} else if cursor != "" {
		return nil, fmt.Errorf("%w: unknown cursor", remote.ErrResync)
	} else {
		var start struct {
			Token string `json:"startPageToken"`
		}
		if err := c.call(ctx, http.MethodGet, "/changes/startPageToken", nil, nil, &start); err != nil {
			return nil, err
		}
		if token = start.Token; token == "" {
			return nil, errors.New("google: no token to list the changes from")
		}
		rf := file{ID: root, Name: "My Drive", MimeType: mimeFolder}
		out.Items = append(out.Items, c.item(&rf, root))
	}
	q := url.Values{"pageSize": {"1000"}, "q": {"trashed = false"}, "fields": {"nextPageToken,files(" + fields + ")"}}
	if page != "" {
		q.Set("pageToken", page)
	}
	var l struct {
		Next  string `json:"nextPageToken"`
		Files []file `json:"files"`
	}
	if err := c.call(ctx, http.MethodGet, "/files", q, nil, &l); err != nil {
		return nil, err
	}
	out.Items = append(out.Items, c.items(l.Files, root)...)
	if l.Next != "" {
		out.Next = "list:" + token + ":" + l.Next
	} else {
		out.Next = "changes:" + token
	}
	return out, nil
}

func (c *Client) changes(ctx context.Context, root, token string) (*remote.Page, error) {
	var l struct {
		Next    string `json:"nextPageToken"`
		Start   string `json:"newStartPageToken"`
		Changes []struct {
			Type    string `json:"changeType"`
			FileID  string `json:"fileId"`
			Removed bool   `json:"removed"`
			File    *file  `json:"file"`
		} `json:"changes"`
	}
	if err := c.call(ctx, http.MethodGet, "/changes", url.Values{"pageToken": {token}, "pageSize": {"1000"}, "includeRemoved": {"true"},
		"fields": {"nextPageToken,newStartPageToken,changes(changeType,fileId,removed,file(" + fields + "))"}}, nil, &l); err != nil {
		return nil, err
	}
	out := &remote.Page{}
	var files []file
	for _, ch := range l.Changes {
		switch {
		case ch.FileID == "" || ch.FileID == root:
		case ch.Removed || ch.File == nil:
			out.Items = append(out.Items, remote.Item{DriveID: root, ID: ch.FileID, Deleted: true})
		default:
			files = append(files, *ch.File)
		}
	}
	out.Items = append(out.Items, c.items(files, root)...)
	switch {
	case l.Next != "":
		out.Next = "changes:" + l.Next
	case l.Start != "":
		out.Final = "changes:" + l.Start
	default:
		return nil, errors.New("google: the changes end without a token to go on from")
	}
	return out, nil
}

// items puts each folder before what is in it: Drive lists them in any order, and what appears in a pinned
// folder is pinned only when the folder is known.
func (c *Client) items(files []file, root string) []remote.Item {
	at := make(map[string]int, len(files))
	for i := range files {
		at[files[i].ID] = i
	}
	out, done := make([]remote.Item, 0, len(files)), make([]bool, len(files))
	var add func(i int)
	add = func(i int) {
		if done[i] {
			return
		}
		done[i] = true
		if p, ok := at[files[i].parent()]; ok {
			add(p)
		}
		out = append(out, c.item(&files[i], root))
	}
	for i := range files {
		add(i)
	}
	return out
}

func (c *Client) Get(ctx context.Context, r remote.Ref) (*remote.Item, error) {
	it, err := c.fileItem(ctx, http.MethodGet, fileURL(r.ID), nil, nil)
	if err == nil && it.Deleted { // (in the bin: gone to everyone but the bin)
		return nil, fmt.Errorf("%w: in the bin", remote.ErrNotFound)
	}
	return it, err
}

// Child finds the item shown as name; a folder before a file.
func (c *Client) Child(ctx context.Context, parent remote.Ref, name string) (*remote.Item, error) {
	root, err := c.rootID(ctx)
	if err != nil {
		return nil, err
	}
	quote := strings.NewReplacer(`\`, `\\`, `'`, `\'`).Replace
	var l struct {
		Files []file `json:"files"`
	}
	if err := c.call(ctx, http.MethodGet, "/files", url.Values{"pageSize": {"100"}, "fields": {"files(" + fields + ")"},
		"q": {fmt.Sprintf("'%s' in parents and name = '%s' and trashed = false", quote(parent.ID), quote(name))}}, nil, &l); err != nil {
		return nil, err
	}
	var found *remote.Item
	for i := range l.Files {
		if it := c.item(&l.Files[i], root); it.Name == name && (found == nil || it.Dir && !found.Dir) {
			found = &it
		}
	}
	if found == nil {
		return nil, fmt.Errorf("%w: no such name in the folder", remote.ErrNotFound)
	}
	return found, nil
}

func (c *Client) webLink(ctx context.Context, r remote.Ref) (string, error) {
	var f struct {
		Link string `json:"webViewLink"`
	}
	if err := c.call(ctx, http.MethodGet, fileURL(r.ID), url.Values{"fields": {"webViewLink"}}, nil, &f); err != nil {
		return "", err
	}
	if f.Link == "" {
		return "", errors.New("google: no page in the answer")
	}
	return f.Link, nil
}

func (c *Client) WebURL(ctx context.Context, r remote.Ref) (string, error) { return c.webLink(ctx, r) }

// taken returns ErrNameTaken when the folder has an item of that name: Drive would make a second one.
func (c *Client) taken(ctx context.Context, parent remote.Ref, name string) error {
	_, err := c.Child(ctx, parent, name)
	switch {
	case errors.Is(err, remote.ErrNotFound):
		return nil
	case err != nil:
		return err
	}
	return remote.ErrNameTaken
}

func (c *Client) Mkdir(ctx context.Context, parent remote.Ref, name string) (*remote.Item, error) {
	if err := c.taken(ctx, parent, name); err != nil {
		return nil, err
	}
	return c.create(ctx, map[string]any{"name": name, "mimeType": mimeFolder, "parents": []string{parent.ID}})
}

// create makes a file or folder under an ID asked for first: a create sent again (its answer lost, the
// connection cut) finds that ID taken — the one made — and does not make a second (audit 6.160.8 R1-08).
func (c *Client) create(ctx context.Context, meta map[string]any) (*remote.Item, error) {
	var ids struct {
		IDs []string `json:"ids"`
	}
	if err := c.call(ctx, http.MethodGet, "/files/generateIds", url.Values{"count": {"1"}, "space": {"drive"}, "type": {"files"}}, nil, &ids); err != nil {
		return nil, err
	}
	if len(ids.IDs) != 1 || ids.IDs[0] == "" {
		return nil, errors.New("google: no ID in the answer")
	}
	meta["id"] = ids.IDs[0]
	it, err := c.fileItem(ctx, http.MethodPost, "/files", nil, meta)
	var ae *graph.APIError
	if errors.As(err, &ae) { // ID taken (409, said in more than one way): made by the try whose answer was lost
		if made, gerr := c.fileItem(ctx, http.MethodGet, fileURL(ids.IDs[0]), nil, nil); gerr == nil {
			return made, nil
		}
	}
	return it, err
}

func (c *Client) raw(ctx context.Context, id string) (*file, error) {
	var f file
	if err := c.call(ctx, http.MethodGet, fileURL(id), url.Values{"fields": {fields}}, nil, &f); err != nil {
		return nil, err
	}
	return &f, nil
}

func (c *Client) Move(ctx context.Context, r, parent remote.Ref, name string) (*remote.Item, error) {
	f, err := c.raw(ctx, r.ID)
	if err != nil {
		return nil, err
	}
	if f.Trashed {
		return nil, fmt.Errorf("%w: in the bin", remote.ErrNotFound)
	}
	q, body := url.Values{}, map[string]any{}
	if from := f.parent(); from != parent.ID {
		q.Set("addParents", parent.ID)
		if from != "" {
			q.Set("removeParents", from)
		}
	}
	if n := f.named(name); n != f.Name {
		body["name"] = n
	}
	if f.MimeType != mimeFolder && !f.Modified.IsZero() { // (a move would stamp it "now")
		body["modifiedTime"] = stamp(f.Modified)
	}
	return c.fileItem(ctx, http.MethodPatch, fileURL(r.ID), q, body)
}

// Delete moves it to the bin.
func (c *Client) Delete(ctx context.Context, r remote.Ref) error {
	return c.call(ctx, http.MethodPatch, fileURL(r.ID), url.Values{"fields": {"id"}}, map[string]any{"trashed": true}, nil)
}

// Restore takes it out of the bin.
func (c *Client) Restore(ctx context.Context, r remote.Ref) error {
	return c.call(ctx, http.MethodPatch, fileURL(r.ID), url.Values{"fields": {"id"}}, map[string]any{"trashed": false}, nil)
}

func (c *Client) Open(ctx context.Context, r remote.Ref, from, to int64) (*remote.Body, error) {
	resp, err := c.h.Do(ctx, &graph.Request{URL: fileURL(r.ID) + "?alt=media",
		Header: http.Header{"Range": {fmt.Sprintf("bytes=%d-%d", from, to-1)}}})
	var ae *graph.APIError
	if errors.As(err, &ae) && ae.Code == "fileNotDownloadable" { // an online document, a shortcut
		b := linkPage(r.ID)
		from, to = min(from, int64(len(b))), min(to, int64(len(b)))
		return &remote.Body{ReadCloser: io.NopCloser(bytes.NewReader(b[from:to]))}, nil
	}
	if err != nil {
		return nil, err
	}
	switch resp.StatusCode {
	case http.StatusPartialContent, http.StatusOK:
		return &remote.Body{ReadCloser: resp.Body, Whole: resp.StatusCode == http.StatusOK}, nil
	}
	resp.Body.Close()
	return nil, fmt.Errorf("google: download answered %s", resp.Status)
}

func (c *Client) NewHash() remote.Hasher { return newMD5() }

func stamp(t time.Time) string { return t.UTC().Format("2006-01-02T15:04:05.000Z") }

// ChunkUnit: Drive takes chunks of a multiple of 256 KiB.
func (c *Client) ChunkUnit() int64 { return 256 << 10 }

// PutEmpty: a new file of nothing but its name; over another, no bytes as its content.
func (c *Client) PutEmpty(ctx context.Context, t remote.Target) (*remote.Item, error) {
	if t.Item.ID == "" {
		if err := c.taken(ctx, t.Parent, t.Name); err != nil {
			return nil, err
		}
		return c.create(ctx, map[string]any{"name": t.Name, "mimeType": "application/octet-stream",
			"parents": []string{t.Parent.ID}, "modifiedTime": stamp(t.MTime)})
	}
	if err := c.unchanged(ctx, t.Item.ID, t.CTag); err != nil {
		return nil, err
	}
	if err := c.call(ctx, http.MethodPatch, c.upload+fileURL(t.Item.ID), url.Values{"uploadType": {"media"}, "fields": {"id"}}, nil, nil); err != nil {
		return nil, err
	}
	return c.fileItem(ctx, http.MethodPatch, fileURL(t.Item.ID), nil, map[string]any{"modifiedTime": stamp(t.MTime)})
}

// unchanged: the file's content is still the version ctag ("": not known) and can be replaced.
func (c *Client) unchanged(ctx context.Context, id, ctag string) error {
	f, err := c.raw(ctx, id)
	switch {
	case err != nil:
		return err
	case f.Trashed:
		return fmt.Errorf("%w: in the bin", remote.ErrNotFound)
	case f.online():
		return errors.New("google: an online document is changed in the browser")
	case ctag != "" && f.MD5 != ctag:
		return remote.ErrChanged
	}
	return nil
}

// A session, as the daemon keeps it: the URL, then the item replaced and the version it had (Drive has no
// "only if unchanged": UploadChunk looks again before the last chunk).
type session struct{ url, id, ctag string }

func (s session) String() string { return strings.Join([]string{s.url, s.id, s.ctag}, "\n") }

func parseSession(v string) (s session) {
	p := append(strings.SplitN(v, "\n", 3), "", "")
	return session{p[0], p[1], p[2]}
}

func (c *Client) start(ctx context.Context, method, u string, meta map[string]any) (string, error) {
	b, err := json.Marshal(meta)
	if err != nil {
		return "", err
	}
	resp, err := c.h.Do(ctx, &graph.Request{Method: method, URL: c.upload + u + "?" + url.Values{"uploadType": {"resumable"}, "fields": {fields}}.Encode(),
		Header: http.Header{"Content-Type": {"application/json; charset=UTF-8"}},
		Body:   func() (io.Reader, error) { return bytes.NewReader(b), nil }})
	if err != nil {
		return "", err
	}
	resp.Body.Close()
	loc := resp.Header.Get("Location")
	if loc == "" {
		return "", errors.New("google: no upload session in the answer")
	}
	return loc, nil
}

func (c *Client) StartUpload(ctx context.Context, t remote.Target) (string, error) {
	meta := map[string]any{"modifiedTime": stamp(t.MTime)}
	if t.Item.ID != "" {
		if err := c.unchanged(ctx, t.Item.ID, t.CTag); err != nil {
			return "", err
		}
		u, err := c.start(ctx, http.MethodPatch, fileURL(t.Item.ID), meta)
		return session{u, t.Item.ID, t.CTag}.String(), err
	}
	if err := c.taken(ctx, t.Parent, t.Name); err != nil {
		return "", err
	}
	meta["name"], meta["parents"] = t.Name, []string{t.Parent.ID}
	u, err := c.start(ctx, http.MethodPost, "/files", meta)
	return u, err
}

// put sends to the session: nil item and how many bytes it has when it wants more (308).
func (c *Client) put(ctx context.Context, u, contentRange string, body func() (io.Reader, error), again func(context.Context) error) (*remote.Item, int64, error) {
	root, err := c.rootID(ctx)
	if err != nil {
		return nil, 0, err
	}
	resp, err := c.h.Do(ctx, &graph.Request{Method: http.MethodPut, URL: u, NoAuth: true, Body: body, Again: again,
		Header: http.Header{"Content-Range": {contentRange}}})
	if s := graph.StatusOf(err); s == http.StatusNotFound || s == http.StatusGone {
		return nil, 0, fmt.Errorf("%w: %w", remote.ErrSessionExpired, err)
	}
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusPermanentRedirect { // 308 "resume incomplete": bytes=0-<last>
		_, last, ok := strings.Cut(resp.Header.Get("Range"), "-")
		if !ok {
			return nil, 0, nil // (nothing yet)
		}
		n, err := strconv.ParseInt(last, 10, 64)
		if err != nil {
			return nil, 0, fmt.Errorf("google: the session's range: %w", err)
		}
		return nil, n + 1, nil
	}
	var f file
	if err := json.NewDecoder(resp.Body).Decode(&f); err != nil {
		return nil, 0, fmt.Errorf("google: decode the uploaded file: %w", err)
	}
	it := c.item(&f, root)
	return &it, 0, nil
}

func (c *Client) UploadOffset(ctx context.Context, v string) (int64, *remote.Item, error) {
	it, n, err := c.put(ctx, parseSession(v).url, "bytes */*", nil, nil)
	return n, it, err
}

func (c *Client) UploadChunk(ctx context.Context, v string, data []byte, off, total int64) (*remote.Item, error) {
	s, end := parseSession(v), off+int64(len(data))
	var check func(context.Context) error // the last chunk replaces the file: only over the version it was based on
	if s.id != "" && end == total {
		check = func(ctx context.Context) error {
			err := c.unchanged(ctx, s.id, s.ctag)
			if errors.Is(err, remote.ErrChanged) {
				_ = c.CancelUpload(ctx, v)
			}
			return err
		}
		if err := check(ctx); err != nil {
			return nil, err
		}
	}
	it, n, err := c.put(ctx, s.url, fmt.Sprintf("bytes %d-%d/%d", off, end-1, total),
		func() (io.Reader, error) { return c.h.Upload.Reader(ctx, bytes.NewReader(data)), nil }, check)
	if err == nil && it == nil && n != end { // (it kept less than was sent)
		return nil, remote.ErrOffset
	}
	return it, err
}

func (c *Client) CancelUpload(ctx context.Context, v string) error {
	resp, err := c.h.Do(ctx, &graph.Request{Method: http.MethodDelete, URL: parseSession(v).url, NoAuth: true})
	if s := graph.StatusOf(err); s == 499 || s == http.StatusNotFound || s == http.StatusGone { // (499: cancelled)
		return nil
	}
	if err != nil {
		return err
	}
	return resp.Body.Close()
}

func (c *Client) Share(ctx context.Context, r remote.Ref, edit bool) (string, error) {
	role := "reader"
	if edit {
		role = "writer"
	}
	if err := c.call(ctx, http.MethodPost, fileURL(r.ID)+"/permissions", url.Values{"fields": {"id"}}, map[string]any{"type": "anyone", "role": role}, nil); err != nil {
		return "", err
	}
	return c.webLink(ctx, r)
}

func (c *Client) Versions(ctx context.Context, r remote.Ref) ([]remote.Version, error) {
	var vs []remote.Version
	for page := ""; ; {
		q := url.Values{"pageSize": {"1000"}, "fields": {"nextPageToken,revisions(id,modifiedTime,size,lastModifyingUser(displayName))"}}
		if page != "" {
			q.Set("pageToken", page)
		}
		var l struct {
			Next      string `json:"nextPageToken"`
			Revisions []struct {
				ID       string    `json:"id"`
				Modified time.Time `json:"modifiedTime"`
				Size     string    `json:"size"`
				By       struct {
					Name string `json:"displayName"`
				} `json:"lastModifyingUser"`
			} `json:"revisions"`
		}
		if err := c.call(ctx, http.MethodGet, fileURL(r.ID)+"/revisions", q, nil, &l); err != nil {
			return nil, err
		}
		for _, v := range l.Revisions {
			n, _ := strconv.ParseInt(v.Size, 10, 64)
			vs = append(vs, remote.Version{ID: v.ID, MTime: v.Modified, Size: n, By: v.By.Name})
		}
		if page = l.Next; page == "" {
			break
		}
	}
	slices.Reverse(vs) // (Drive: oldest first)
	return vs, nil
}

func (c *Client) OpenVersion(ctx context.Context, r remote.Ref, version string) (io.ReadCloser, error) {
	resp, err := c.h.Do(ctx, &graph.Request{URL: fileURL(r.ID) + "/revisions/" + url.PathEscape(version) + "?alt=media"})
	if err != nil {
		return nil, err
	}
	return resp.Body, nil
}

// sized tells the HTTP layer how long a stream is.
type sized struct {
	io.Reader
	n int
}

func (s sized) Len() int { return s.n }

// RestoreVersion sends the old content again as the newest (Drive has no "restore").
func (c *Client) RestoreVersion(ctx context.Context, r remote.Ref, version string) error {
	vs, err := c.Versions(ctx, r)
	if err != nil {
		return err
	}
	i := slices.IndexFunc(vs, func(v remote.Version) bool { return v.ID == version })
	if i < 0 {
		return fmt.Errorf("%w: no such version", remote.ErrNotFound)
	}
	size := vs[i].Size
	if size == 0 {
		_, err := c.PutEmpty(ctx, remote.Target{Item: r, MTime: time.Now()})
		return err
	}
	u, err := c.start(ctx, http.MethodPatch, fileURL(r.ID), map[string]any{"modifiedTime": stamp(time.Now())})
	if err != nil {
		return err
	}
	var open []io.Closer // (one for each try)
	defer func() {
		for _, b := range open {
			b.Close()
		}
	}()
	it, _, err := c.put(ctx, u, fmt.Sprintf("bytes 0-%d/%d", size-1, size), func() (io.Reader, error) {
		b, err := c.OpenVersion(ctx, r, version)
		if err != nil {
			return nil, err
		}
		open = append(open, b)
		return sized{io.LimitReader(b, size), int(size)}, nil
	}, nil) // (asked for over whatever version is there)
	if err == nil && it == nil {
		return errors.New("google: the version was not taken whole")
	}
	return err
}

// shown is the name in the folder here.
func (f *file) shown() string {
	n := strings.ReplaceAll(f.Name, "/", "∕")
	n = strings.Map(func(r rune) rune {
		if r == 0 {
			return -1
		}
		return r
	}, n)
	if n == "" || n == "." || n == ".." {
		n = "_" + n
	}
	if f.online() {
		n = shorten(n, linkExt(f.MimeType))
	}
	return shorten(n, "")
}

// named is the name in the cloud for a wish made here: unchanged when the wish is how the item shows.
func (f *file) named(wish string) string {
	n := f.shown()
	if wish == n || wish == (rules{}).Distinct(n, f.ID) {
		return f.Name
	}
	if f.online() {
		wish = strings.TrimSuffix(wish, linkExt(f.MimeType))
	}
	return wish
}

// maxName is the longest name a Linux file system takes, in bytes.
const maxName = 255

// shorten is name + tail within maxName: name loses its end, its extension kept.
func shorten(name, tail string) string {
	if len(name)+len(tail) <= maxName {
		return name + tail
	}
	ext := path.Ext(name)
	if len(ext) > 16 {
		ext = ""
	}
	stem := strings.TrimSuffix(name, ext)
	stem = stem[:maxName-len(ext)-len(tail)]
	return strings.ToValidUTF8(stem, "") + ext + tail
}
