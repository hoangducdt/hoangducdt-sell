package graphtest

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// The write side of the fake: PUT content (new / existing), upload sessions (Content-Range chunks, status,
// expiry), folders (POST children), PATCH (rename / move / mtime), DELETE, GET one item. Names clash in any
// case, as in OneDrive. Counters let tests see what reached the "cloud".

type session struct {
	drive              *Drive
	parent, name, item string // a new file under parent, or an existing item
	data               []byte
	total              int64
	mtime              time.Time
}

// SessionsExpire makes every upload session answer 404 from now on (expired).
func (s *Server) SessionsExpire() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.expired = true
	s.sessions = map[string]*session{}
}

// Content returns a file's content in the fake drive ("" when none), by ID in any case.
func (d *Drive) Content(id string) (string, bool) {
	d.srv.mu.Lock()
	defer d.srv.mu.Unlock()
	_, it := d.srv.find(d.ID, id)
	if it == nil || it.deleted {
		return "", false
	}
	return string(it.content), true
}

// Lookup finds a live item by path from the root ("Docs/a.txt"), returning its ID.
func (d *Drive) Lookup(path string) (string, bool) {
	d.srv.mu.Lock()
	defer d.srv.mu.Unlock()
	at := d.RootID
	for _, part := range strings.Split(strings.Trim(path, "/"), "/") {
		if part == "" {
			continue
		}
		next := ""
		for _, c := range d.items {
			if c.parent == at && !c.deleted && strings.EqualFold(c.name, part) {
				next = c.id
			}
		}
		if next == "" {
			return "", false
		}
		at = next
	}
	return at, true
}

// MTime returns an item's fileSystemInfo mtime.
func (d *Drive) MTime(id string) time.Time {
	d.srv.mu.Lock()
	defer d.srv.mu.Unlock()
	_, it := d.srv.find(d.ID, id)
	if it == nil {
		return time.Time{}
	}
	return it.mtime
}

func (d *Drive) childNamed(parent, name string) *fakeItem {
	for _, c := range d.items {
		if c.parent == parent && !c.deleted && strings.EqualFold(c.name, name) {
			return c
		}
	}
	return nil
}

func readJSON(r *http.Request, v any) error {
	b, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		return err
	}
	if len(b) == 0 {
		return nil
	}
	return json.Unmarshal(b, v)
}

func (d *Drive) writeItem(w http.ResponseWriter, status int, it *fakeItem) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(d.itemJSON(it, it.id == d.RootID))
}

// routeWrite serves the write side. Called with s.mu held; false when the request is not for it.
func (s *Server) routeWrite(w http.ResponseWriter, r *http.Request) bool {
	// as the real service: a file body must say its size (a chunked one is refused — 6.159.11.3)
	if r.Method == http.MethodPut && r.ContentLength < 0 {
		graphError(w, http.StatusBadRequest, "invalidRequest", "The size of the provided stream is not known")
		return true
	}
	if strings.HasPrefix(r.URL.Path, "/upload/") {
		s.serveSession(w, r)
		return true
	}
	rest, ok := strings.CutPrefix(r.URL.Path, "/v1.0/drives/")
	if !ok {
		return false
	}
	driveID, rest, _ := strings.Cut(rest, "/")
	rest, ok = strings.CutPrefix(rest, "items/")
	if !ok {
		return false
	}
	d, _ := s.find(driveID, "")
	for _, dd := range s.drives {
		if strings.EqualFold(dd.ID, driveID) || strings.EqualFold(dd.EmitID, driveID) {
			d = dd
		}
	}
	if d == nil {
		return false
	}
	// items/{parent}:/{name}:/content | items/{parent}:/{name}:/createUploadSession
	if p, tail, ok := strings.Cut(rest, ":/"); ok {
		name, op, _ := strings.Cut(tail, ":/")
		name, _ = url.PathUnescape(name)
		_, parent := s.find(d.ID, p)
		if parent == nil || parent.deleted || !parent.folder {
			graphError(w, 404, "itemNotFound", "parent not found")
			return true
		}
		switch {
		case op == "content" && r.Method == http.MethodPut:
			if ex := d.childNamed(parent.id, name); ex != nil {
				if r.URL.Query().Get("@microsoft.graph.conflictBehavior") == "fail" {
					graphError(w, 409, "nameAlreadyExists", "an item with this name exists")
					return true
				}
				d.putContent(w, r, ex)
				return true
			}
			it := &fakeItem{id: d.newID(), name: name, parent: parent.id, etag: 1, ctag: 1, mtime: d.tick()}
			d.items[it.id] = it
			d.putContent(w, r, it)
			return true
		case op == "createUploadSession" && r.Method == http.MethodPost:
			s.newSession(w, r, d, parent.id, name, "")
			return true
		}
		return false
	}
	id, op, _ := strings.Cut(rest, "/")
	id, _ = url.PathUnescape(id)
	_, it := s.find(d.ID, id)
	if it == nil || it.deleted {
		graphError(w, 404, "itemNotFound", "no such item")
		return true
	}
	switch {
	case op == "" && r.Method == http.MethodGet:
		d.writeItem(w, 200, it)
	case op == "" && r.Method == http.MethodDelete:
		if s.Locked[it.id] {
			graphError(w, 423, "resourceLocked", "the file is open somewhere")
			return true
		}
		d.items[it.id].deleted = true
		var del func(string)
		del = func(p string) {
			for _, c := range d.items {
				if c.parent == p && !c.deleted {
					c.deleted = true
					del(c.id)
				}
			}
		}
		del(it.id)
		d.touch(it.id)
		s.Deletes++
		w.WriteHeader(http.StatusNoContent)
	case op == "" && r.Method == http.MethodPatch:
		var body struct {
			Name            *string `json:"name"`
			ParentReference *struct {
				ID string `json:"id"`
			} `json:"parentReference"`
			FileSystemInfo *struct {
				LastModifiedDateTime time.Time `json:"lastModifiedDateTime"`
			} `json:"fileSystemInfo"`
		}
		if err := readJSON(r, &body); err != nil {
			graphError(w, 400, "invalidRequest", err.Error())
			return true
		}
		parent, name := it.parent, it.name
		if body.ParentReference != nil && body.ParentReference.ID != "" {
			_, p := s.find(d.ID, body.ParentReference.ID)
			if p == nil || !p.folder {
				graphError(w, 400, "invalidRequest", "no such parent")
				return true
			}
			parent = p.id
		}
		if body.Name != nil {
			name = *body.Name
		}
		if ex := d.childNamed(parent, name); ex != nil && ex != it {
			graphError(w, 409, "nameAlreadyExists", "an item with this name exists")
			return true
		}
		if parent != it.parent || name != it.name {
			it.parent, it.name = parent, name
			it.etag++
		}
		if body.FileSystemInfo != nil {
			it.mtime = body.FileSystemInfo.LastModifiedDateTime.UTC()
			it.etag++
		}
		d.touch(it.id)
		d.writeItem(w, 200, it)
	case op == "children" && r.Method == http.MethodPost:
		var body struct {
			Name     string `json:"name"`
			Folder   any    `json:"folder"`
			Conflict string `json:"@microsoft.graph.conflictBehavior"`
		}
		if err := readJSON(r, &body); err != nil || body.Name == "" || body.Folder == nil {
			graphError(w, 400, "invalidRequest", "a folder needs a name")
			return true
		}
		if ex := d.childNamed(it.id, body.Name); ex != nil {
			graphError(w, 409, "nameAlreadyExists", "an item with this name exists")
			return true
		}
		nf := &fakeItem{id: d.newID(), name: body.Name, parent: it.id, folder: true, etag: 1, ctag: 1, mtime: d.tick()}
		d.items[nf.id] = nf
		d.touch(nf.id)
		d.writeItem(w, 201, nf)
	case op == "content" && r.Method == http.MethodPut:
		d.putContent(w, r, it)
	case op == "createUploadSession" && r.Method == http.MethodPost:
		s.newSession(w, r, d, "", "", it.id)
	default:
		return false
	}
	return true
}

func (d *Drive) putContent(w http.ResponseWriter, r *http.Request, it *fakeItem) {
	b, err := io.ReadAll(r.Body)
	if err != nil {
		graphError(w, 400, "invalidRequest", err.Error())
		return
	}
	if len(b) > 4<<20 {
		graphError(w, 413, "requestTooLarge", "simple upload is limited to 4 MiB")
		return
	}
	status := 200
	if it.ctag == 1 && len(it.content) == 0 && it.etag == 1 {
		status = 201
	}
	it.content = b
	it.etag++
	it.ctag++
	it.mtime = d.tick() // a simple PUT: the server's time
	d.touch(it.id)
	d.srv.Puts++
	d.writeItem(w, status, it)
}

func (s *Server) newSession(w http.ResponseWriter, r *http.Request, d *Drive, parent, name, item string) {
	var body struct {
		Item struct {
			Conflict       string `json:"@microsoft.graph.conflictBehavior"`
			FileSystemInfo *struct {
				LastModifiedDateTime time.Time `json:"lastModifiedDateTime"`
			} `json:"fileSystemInfo"`
		} `json:"item"`
	}
	_ = readJSON(r, &body)
	if item == "" {
		if ex := d.childNamed(parent, name); ex != nil {
			if body.Item.Conflict == "fail" {
				graphError(w, 409, "nameAlreadyExists", "an item with this name exists")
				return
			}
			item = ex.id
		}
	}
	if s.sessions == nil {
		s.sessions = map[string]*session{}
	}
	s.nsess++
	key := strconv.Itoa(s.nsess)
	ss := &session{drive: d, parent: parent, name: name, item: item}
	if body.Item.FileSystemInfo != nil {
		ss.mtime = body.Item.FileSystemInfo.LastModifiedDateTime.UTC()
	}
	s.sessions[key] = ss
	s.expired = false
	writeJSON(w, map[string]any{"uploadUrl": strings.Replace(s.URL, "127.0.0.1", "localhost", 1) + "/upload/" + key,
		"expirationDateTime": time.Now().Add(time.Hour).UTC().Format(time.RFC3339)})
}

// serveSession: PUT a chunk (Content-Range: bytes a-b/total), GET the status, DELETE to cancel.
func (s *Server) serveSession(w http.ResponseWriter, r *http.Request) {
	key := strings.TrimPrefix(r.URL.Path, "/upload/")
	ss := s.sessions[key]
	if ss == nil || s.expired {
		graphError(w, 404, "itemNotFound", "the upload session does not exist or expired")
		return
	}
	if r.Header.Get("Authorization") != "" {
		s.authLeaks++
	}
	next := func() []string { return []string{fmt.Sprintf("%d-", len(ss.data))} }
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, map[string]any{"nextExpectedRanges": next()})
		return
	case http.MethodDelete:
		delete(s.sessions, key)
		w.WriteHeader(http.StatusNoContent)
		return
	case http.MethodPut:
	default:
		w.WriteHeader(405)
		return
	}
	var a, b, total int64
	if _, err := fmt.Sscanf(r.Header.Get("Content-Range"), "bytes %d-%d/%d", &a, &b, &total); err != nil {
		graphError(w, 400, "invalidRange", "bad Content-Range")
		return
	}
	body, err := io.ReadAll(r.Body)
	if err != nil {
		return
	}
	last := b == total-1
	switch {
	case int64(len(body)) != b-a+1:
		graphError(w, 400, "invalidRange", "length does not match the range")
		return
	case a != int64(len(ss.data)):
		graphError(w, 416, "invalidRange", "unexpected start")
		return
	case !last && (b-a+1)%(320<<10) != 0:
		graphError(w, 400, "invalidRange", "chunks must be multiples of 320 KiB")
		return
	case b-a+1 > 60<<20:
		graphError(w, 413, "requestTooLarge", "chunk over 60 MiB")
		return
	}
	ss.data = append(ss.data, body...)
	ss.total = total
	s.Chunks++
	if !last {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusAccepted)
		_ = json.NewEncoder(w).Encode(map[string]any{"nextExpectedRanges": next()})
		return
	}
	d := ss.drive
	delete(s.sessions, key)
	var it *fakeItem
	status := 200
	if ss.item != "" {
		_, it = s.find(d.ID, ss.item)
	}
	if it == nil {
		it = &fakeItem{id: d.newID(), name: ss.name, parent: ss.parent}
		d.items[it.id] = it
		status = 201
	}
	it.content = ss.data
	it.etag++
	it.ctag++
	it.mtime = d.tick()
	if !ss.mtime.IsZero() {
		it.mtime = ss.mtime
	}
	d.touch(it.id)
	d.writeItem(w, status, it)
}
