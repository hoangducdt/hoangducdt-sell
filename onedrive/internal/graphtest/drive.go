package graphtest

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"sell-onedrive/internal/quickxor"
)

// Drive is a fake OneDrive (Personal) with a change log, served at /delta the way Graph does it: a full
// enumeration (parents first) without a token, changes since a token otherwise, pages of PageSize with
// @odata.nextLink, an @odata.deltaLink at the end, 410 for an expired token. Like Personal, deleting a
// folder logs the folder only, not its children; drive IDs are written as EmitID (upper case, the leading
// zero dropped) so the client must normalise them.
type Drive struct {
	ID       string // upper-case 16 hex digits
	EmitID   string // how parentReference.driveId spells it
	RootID   string
	PageSize int // [3]

	srv         *Server
	items       map[string]*fakeItem
	log         []string // changed item IDs; token N = everything after the first N entries
	expiredFrom int      // tokens below this answer 410
	n           int
	clock       time.Time
}

type fakeItem struct {
	id, name, parent string
	folder, deleted  bool
	content          []byte
	etag, ctag       int
	mtime            time.Time
	remoteDrive      *Drive // a folder shared from another drive, added here
	remoteID         string
	notebook         bool
	malware          bool
}

// NewDrive adds a drive. The first one is the user's own (/me/drive); others are reached as /drives/{id}.
func (s *Server) NewDrive(id string) *Drive {
	id = strings.ToUpper(id)
	d := &Drive{ID: id, EmitID: strings.TrimLeft(id, "0"), PageSize: 3, srv: s, items: map[string]*fakeItem{},
		clock: time.Date(2026, 3, 4, 5, 6, 7, 0, time.UTC)}
	d.RootID = d.newID()
	d.items[d.RootID] = &fakeItem{id: d.RootID, name: "root", folder: true, etag: 1, ctag: 1, mtime: d.clock}
	d.log = append(d.log, d.RootID)
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.drives == nil {
		s.drives = map[string]*Drive{}
	}
	if s.me == nil {
		s.me = d
		// (/me/drive names it, as Graph does — the daemon checks the account by it)
		s.DriveJSON = strings.Replace(s.DriveJSON, `"id":"0123456789abcdef"`, `"id":"`+d.EmitID+`"`, 1)
	}
	s.drives[id] = d
	return d
}

func (d *Drive) newID() string { d.n++; return fmt.Sprintf("%s!%d", d.ID, 100+d.n) }

func (d *Drive) tick() time.Time { d.clock = d.clock.Add(time.Minute); return d.clock }

func (d *Drive) touch(id string) { d.log = append(d.log, id) }

func (d *Drive) add(parent, name string, folder bool, content []byte) string {
	d.srv.mu.Lock()
	defer d.srv.mu.Unlock()
	id := d.newID()
	d.items[id] = &fakeItem{id: id, name: name, parent: parent, folder: folder, content: content, etag: 1, ctag: 1, mtime: d.tick()}
	d.touch(id)
	return id
}

// AddFolder creates a folder and returns its ID.
func (d *Drive) AddFolder(parent, name string) string { return d.add(parent, name, true, nil) }

// AddFile creates a file and returns its ID.
func (d *Drive) AddFile(parent, name, content string) string {
	return d.add(parent, name, false, []byte(content))
}

// AddNotebook creates a OneNote notebook (a package, which the daemon skips).
func (d *Drive) AddNotebook(parent, name string) string {
	id := d.add(parent, name, true, nil)
	d.edit(id, func(it *fakeItem) { it.notebook = true })
	return id
}

// AddShared puts a folder of another drive into this one, as "Add to my OneDrive" does.
func (d *Drive) AddShared(parent, name string, from *Drive, folderID string) string {
	id := d.add(parent, name, true, nil)
	d.edit(id, func(it *fakeItem) { it.remoteDrive, it.remoteID = from, folderID })
	return id
}

func (d *Drive) edit(id string, f func(*fakeItem)) {
	d.srv.mu.Lock()
	defer d.srv.mu.Unlock()
	it := d.items[id]
	if it == nil {
		panic("graphtest: no item " + id)
	}
	f(it)
	d.touch(id)
}

// Write replaces a file's content (eTag and cTag change).
func (d *Drive) Write(id, content string) {
	d.edit(id, func(it *fakeItem) { it.content = []byte(content); it.etag++; it.ctag++; it.mtime = d.tick() })
}

// RestoreVersion puts back an older content as OneDrive does on a version restored: the eTag changes, the
// cTag does NOT (seen on the real drive), the mtime is the old one's.
func (d *Drive) RestoreVersion(id, content string) {
	d.edit(id, func(it *fakeItem) { it.content = []byte(content); it.etag++ })
}

// Rename renames an item (eTag changes, cTag does not).
func (d *Drive) Rename(id, name string) { d.edit(id, func(it *fakeItem) { it.name = name; it.etag++ }) }

// Move moves an item under another folder (eTag changes, cTag does not).
func (d *Drive) Move(id, parent string) {
	d.edit(id, func(it *fakeItem) { it.parent = parent; it.etag++ })
}

// MarkMalware flags a file as malware.
func (d *Drive) MarkMalware(id string) {
	d.edit(id, func(it *fakeItem) { it.malware = true; it.etag++ })
}

// Delete deletes an item and everything under it; only the item itself is logged (as Personal does).
func (d *Drive) Delete(id string) {
	d.edit(id, func(it *fakeItem) {})
	d.srv.mu.Lock()
	defer d.srv.mu.Unlock()
	var del func(string)
	del = func(id string) {
		d.items[id].deleted = true
		for _, c := range d.items {
			if c.parent == id && !c.deleted {
				del(c.id)
			}
		}
	}
	del(id)
}

// ExpireTokens makes every delta token handed out so far answer 410 Gone.
func (d *Drive) ExpireTokens() {
	d.srv.mu.Lock()
	defer d.srv.mu.Unlock()
	d.expiredFrom = len(d.log) + 1
}

// under reports whether id is top or below it (deleted items keep their parent, so it works for them).
func (d *Drive) under(id, top string) bool {
	for i := 0; i < 1000 && id != ""; i++ {
		if id == top {
			return true
		}
		it := d.items[id]
		if it == nil {
			return false
		}
		id = it.parent
	}
	return false
}

// serveDelta answers a delta request for the subtree at top. Called with s.mu held.
func (d *Drive) serveDelta(w http.ResponseWriter, r *http.Request, top string) {
	q := r.URL.Query()
	skip, _ := strconv.Atoi(q.Get("skip"))
	var ids []string
	if tok := q.Get("token"); tok == "" { // full enumeration, parents before children
		queue := []string{top}
		for len(queue) > 0 {
			id := queue[0]
			queue = queue[1:]
			if it := d.items[id]; it != nil && !it.deleted {
				ids = append(ids, id)
				queue = append(queue, d.sortedChildren(id)...)
			}
		}
	} else {
		t, _ := strconv.Atoi(tok)
		if t < d.expiredFrom {
			graphError(w, http.StatusGone, "resyncRequired", "Resync required. Replace any local items with the server's version")
			return
		}
		seen := map[string]bool{}
		for i := len(d.log) - 1; i >= t && i >= 0; i-- { // last change of each item, then put back in order
			if id := d.log[i]; !seen[id] && d.under(id, top) {
				seen[id] = true
				ids = append([]string{id}, ids...)
			}
		}
	}
	page := map[string]any{}
	end := min(skip+max(d.PageSize, 1), len(ids))
	vals := []any{}
	for _, id := range ids[min(skip, len(ids)):end] {
		vals = append(vals, d.itemJSON(d.items[id], id == top && top == d.RootID))
	}
	page["value"] = vals
	base := d.srv.URL + r.URL.Path + "?"
	if end < len(ids) {
		v := url.Values{"skip": {strconv.Itoa(end)}}
		if t := q.Get("token"); t != "" {
			v.Set("token", t)
		}
		page["@odata.nextLink"] = base + v.Encode()
	} else {
		page["@odata.deltaLink"] = base + url.Values{"token": {strconv.Itoa(len(d.log))}}.Encode()
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(page)
}

func (d *Drive) sortedChildren(id string) []string {
	var out []string
	for _, c := range d.items {
		if c.parent == id && !c.deleted {
			out = append(out, c.id)
		}
	}
	// stable order: by numeric suffix (creation order)
	for i := 1; i < len(out); i++ {
		for j := i; j > 0 && idNum(out[j]) < idNum(out[j-1]); j-- {
			out[j], out[j-1] = out[j-1], out[j]
		}
	}
	return out
}

func idNum(id string) int {
	_, n, _ := strings.Cut(id, "!")
	v, _ := strconv.Atoi(n)
	return v
}

func (d *Drive) itemJSON(it *fakeItem, isRoot bool) map[string]any {
	m := map[string]any{"id": it.id}
	ref := map[string]any{"driveId": d.EmitID, "driveType": "personal"}
	if it.parent != "" {
		ref["id"] = it.parent
	}
	m["parentReference"] = ref
	if it.deleted {
		m["deleted"] = map[string]any{"state": "deleted"}
		if !it.folder { // Personal: a deleted file's hash is all zeros — never compare it
			m["file"] = map[string]any{"hashes": map[string]any{"quickXorHash": "AAAAAAAAAAAAAAAAAAAAAAAAAAA="}}
		}
		return m
	}
	m["name"] = it.name
	m["eTag"] = fmt.Sprintf("\"{%s},%d\"", it.id, it.etag)
	m["cTag"] = fmt.Sprintf("\"c:{%s},%d\"", it.id, it.ctag)
	m["size"] = len(it.content)
	m["lastModifiedDateTime"] = it.mtime.Add(time.Second).Format(time.RFC3339) // the server's time
	m["fileSystemInfo"] = map[string]any{"lastModifiedDateTime": it.mtime.Format(time.RFC3339)}
	switch {
	case isRoot:
		m["root"] = map[string]any{}
		m["folder"] = map[string]any{"childCount": 0}
	case it.remoteDrive != nil:
		m["remoteItem"] = map[string]any{"id": it.remoteID, "folder": map[string]any{"childCount": 0},
			"parentReference": map[string]any{"driveId": it.remoteDrive.EmitID, "driveType": "personal"}}
	case it.notebook:
		m["package"] = map[string]any{"type": "oneNote"}
	case it.folder:
		m["folder"] = map[string]any{"childCount": 0}
	default:
		m["file"] = map[string]any{"mimeType": "application/octet-stream",
			"hashes": map[string]any{"quickXorHash": quickxor.Sum(it.content)}}
	}
	if it.malware {
		m["malware"] = map[string]any{"description": "test"}
	}
	return m
}

// routeDelta finds the drive and subtree of a delta path. Called with s.mu held.
func (s *Server) routeDelta(path string) (*Drive, string, bool) {
	if path == "/v1.0/me/drive/root/delta" && s.me != nil {
		return s.me, s.me.RootID, true
	}
	rest, ok := strings.CutPrefix(path, "/v1.0/drives/")
	if !ok || !strings.HasSuffix(rest, "/delta") {
		return nil, "", false
	}
	parts := strings.Split(strings.TrimSuffix(rest, "/delta"), "/")
	if len(parts) != 3 || parts[1] != "items" {
		return nil, "", false
	}
	for _, d := range s.drives {
		if strings.EqualFold(d.ID, parts[0]) || strings.EqualFold(d.EmitID, parts[0]) {
			if id, err := url.PathUnescape(parts[2]); err == nil {
				for _, it := range d.items { // Graph takes IDs in any case
					if strings.EqualFold(it.id, id) {
						return d, it.id, true
					}
				}
			}
		}
	}
	return nil, "", false
}

// find returns the drive and the item with that ID (any case). Called with s.mu held.
func (s *Server) find(drive, id string) (*Drive, *fakeItem) {
	for _, d := range s.drives {
		if drive != "" && !strings.EqualFold(d.ID, drive) && !strings.EqualFold(d.EmitID, drive) {
			continue
		}
		for _, it := range d.items {
			if strings.EqualFold(it.id, id) {
				return d, it
			}
		}
	}
	return nil, nil
}

// routeContent serves GET /v1.0/drives/{d}/items/{id}/content as Graph does: 302 to a pre-authenticated
// download URL (/download/…), which honours Range (206) unless IgnoreRange is set. Called with s.mu held;
// returns false when the path is not a content request.
func (s *Server) routeContent(w http.ResponseWriter, r *http.Request) bool {
	rest, ok := strings.CutPrefix(r.URL.Path, "/v1.0/drives/")
	if !ok || !strings.HasSuffix(rest, "/content") {
		return false
	}
	parts := strings.Split(strings.TrimSuffix(rest, "/content"), "/")
	if len(parts) != 3 || parts[1] != "items" {
		return false
	}
	id, _ := url.PathUnescape(parts[2])
	d, it := s.find(parts[0], id)
	if it == nil || it.deleted || it.folder {
		graphError(w, http.StatusNotFound, "itemNotFound", "no such file")
		return true
	}
	// another host name for the same server, as Graph's download host is not graph.microsoft.com
	http.Redirect(w, r, strings.Replace(s.URL, "127.0.0.1", "localhost", 1)+"/download/"+url.PathEscape(d.ID)+"/"+url.PathEscape(it.id)+"?v="+strconv.Itoa(it.ctag), http.StatusFound)
	return true
}

// serveDownload is the pre-authenticated download. Called with s.mu held; the content is copied first.
func (s *Server) serveDownload(w http.ResponseWriter, r *http.Request) bool {
	rest, ok := strings.CutPrefix(r.URL.Path, "/download/")
	if !ok {
		return false
	}
	drive, id, _ := strings.Cut(rest, "/")
	_, it := s.find(drive, id)
	if it == nil || it.deleted {
		w.WriteHeader(http.StatusNotFound)
		return true
	}
	if r.Header.Get("Authorization") != "" {
		s.authLeaks++ // the token must not follow the redirect to the download host
	}
	content := append([]byte(nil), it.content...)
	ignore := s.IgnoreRange
	cw := &countWriter{ResponseWriter: w, ctx: r.Context(), cut: -1, stall: -1}
	if s.CutAfter > 0 {
		cw.cut = max(s.CutAfter-s.served, 0)
	}
	if s.StallAfter > 0 {
		cw.stall = max(s.StallAfter-s.served, 0)
	}
	s.mu.Unlock()
	defer func() { // held again on return, as the caller expects; a cut connection (a panic) leaves it free
		if p := recover(); p != nil {
			s.mu.Lock()
			s.served += cw.n
			s.mu.Unlock()
			panic(p)
		}
		s.mu.Lock()
		s.served += cw.n
	}()
	if ignore {
		r.Header.Del("Range")
	}
	http.ServeContent(cw, r, "", time.Time{}, bytes.NewReader(content))
	return true
}

// countWriter counts the body bytes; cut / stall ≥ 0: bytes until the connection breaks / the body stops
type countWriter struct {
	http.ResponseWriter
	ctx        context.Context
	n          int64
	cut, stall int64
}

func (c *countWriter) Write(p []byte) (int, error) {
	limit := int64(-1)
	for _, l := range []int64{c.cut, c.stall} {
		if l >= 0 && (limit < 0 || l < limit) {
			limit = l
		}
	}
	if limit >= 0 && c.n+int64(len(p)) > limit {
		n, _ := c.ResponseWriter.Write(p[:limit-c.n])
		c.n += int64(n)
		if f, ok := c.ResponseWriter.(http.Flusher); ok {
			f.Flush()
		}
		if limit == c.stall {
			<-c.ctx.Done()
		}
		panic(http.ErrAbortHandler)
	}
	n, err := c.ResponseWriter.Write(p)
	c.n += int64(n)
	return n, err
}

// Served is how many content bytes the download URLs have sent.
func (s *Server) Served() int64 {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.served
}

// AuthLeaks counts download requests that carried an Authorization header.
func (s *Server) AuthLeaks() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.authLeaks
}
