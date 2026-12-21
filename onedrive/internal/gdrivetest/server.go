// Package gdrivetest is a fake Google Drive for tests, answering as the real one was seen to (2026-12-20,
// docs/6.160.4-gdrive-client.md): items in no order, only the folder reported when one goes to the bin but
// all of it when it comes back, modifiedTime stamped by a move that does not give it, two items of one name,
// 308 without a Location, the finished file answered by a session asked again, 403 for "slow down".
package gdrivetest

import (
	"bytes"
	"crypto/md5"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

const Folder = "application/vnd.google-apps.folder"

// Server is the fake drive. Its fields are set before use.
type Server struct {
	*httptest.Server
	PageSize int // items per page of a list [2]
	// ClientID, ClientSecret: the OAuth client the token endpoint takes [id, s3cret]
	ClientID, ClientSecret string
	Scope                  string // what a sign-in grants ("" = Drive)

	mu         sync.Mutex
	files      map[string]*File
	log        []string // changed IDs; token N: all after the first N
	sessions   map[string]*session
	n          int
	clock      time.Time
	limited    int    // answers of 403 rateLimitExceeded still to give
	loseLast   bool   // the next upload ends but its answer is lost
	loseCreate bool   // the next create is made but its answer is lost
	failChunk  func() // the next chunk answers 503 once this ran (unlocked)
	reqs       []string
	onChunk    func() // before a chunk is taken
	denied     bool
	access     string // the access token given last; "": no sign-in asked for
	revoked    bool
}

// File is a file or folder of the fake.
type File struct {
	ID, Name, Mime, Parent string
	Data                   []byte
	Trashed                bool // itself
	NoEdit                 bool
	Modified               time.Time
	version                int
	revs                   []rev
}

type rev struct {
	id   string
	data []byte
	at   time.Time
}

type session struct {
	id       string // the file replaced
	meta     map[string]any
	data     []byte
	done     string
	replaces bool
}

// New starts one, with a root called "root0".
func New(t interface{ Cleanup(func()) }) *Server {
	s := &Server{PageSize: 2, ClientID: "id", ClientSecret: "s3cret", files: map[string]*File{}, sessions: map[string]*session{}, clock: time.Date(2026, 3, 4, 5, 6, 7, 0, time.UTC)}
	s.files["root0"] = &File{ID: "root0", Name: "My Drive", Mime: Folder, version: 1}
	s.Server = httptest.NewServer(http.HandlerFunc(s.serve))
	t.Cleanup(s.Close)
	return s
}

func (s *Server) tick() time.Time { s.clock = s.clock.Add(time.Minute); return s.clock }

// Add puts a file (or a Folder) in and returns its ID. IDs sort against their order of making.
func (s *Server) Add(parent, name, mime, data string) string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.add(parent, name, mime, []byte(data), s.tick())
}

func (s *Server) add(parent, name, mime string, data []byte, at time.Time) string {
	s.n++
	return s.addAs(fmt.Sprintf("1F%03dxyz", 999-s.n), parent, name, mime, data, at)
}

func (s *Server) addAs(id, parent, name, mime string, data []byte, at time.Time) string {
	f := &File{ID: id, Name: name, Mime: mime, Parent: parent, Modified: at}
	s.files[id] = f
	s.setData(f, data)
	return id
}

func (s *Server) setData(f *File, data []byte) {
	s.n++
	f.Data = bytes.Clone(data)
	f.revs = append(f.revs, rev{fmt.Sprintf("0Brev%d", s.n), f.Data, f.Modified})
	s.touch(f)
}

func (s *Server) touch(f *File) { f.version++; s.log = append(s.log, f.ID) }

// Edit changes a file as its owner would elsewhere.
func (s *Server) Edit(id string, f func(*File)) {
	s.mu.Lock()
	defer s.mu.Unlock()
	f(s.files[id])
	s.touch(s.files[id])
}

// Write gives a file other content.
func (s *Server) Write(id, data string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.files[id].Modified = s.tick()
	s.setData(s.files[id], []byte(data))
}

// Named returns the files of that name that are not in the bin.
func (s *Server) Named(name string) (out []File) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, f := range s.files {
		if f.Name == name && !s.binned(f) {
			out = append(out, *f)
		}
	}
	return out
}

// File returns a copy of a file.
func (s *Server) File(id string) File { s.mu.Lock(); defer s.mu.Unlock(); return *s.files[id] }

// Limit makes the next n requests answer 403 rateLimitExceeded.
func (s *Server) Limit(n int) { s.mu.Lock(); s.limited = n; s.mu.Unlock() }

// LoseLastAnswer drops the connection once the next upload is whole.
func (s *Server) LoseLastAnswer() { s.mu.Lock(); s.loseLast = true; s.mu.Unlock() }

// LoseCreateAnswer drops the connection once the next file or folder is created (it is there).
func (s *Server) LoseCreateAnswer() { s.mu.Lock(); s.loseCreate = true; s.mu.Unlock() }

// OnChunk runs f once, when the next chunk comes.
func (s *Server) OnChunk(f func()) { s.mu.Lock(); s.onChunk = f; s.mu.Unlock() }

// FailChunk makes the next chunk answer 503 (not kept) once f ran: what happens elsewhere meanwhile.
func (s *Server) FailChunk(f func()) { s.mu.Lock(); s.failChunk = f; s.mu.Unlock() }

// ExpireSessions forgets every upload session.
func (s *Server) ExpireSessions() { s.mu.Lock(); clear(s.sessions); s.mu.Unlock() }

// Forget drops the change log: tokens of before are refused.
func (s *Server) Forget() { s.mu.Lock(); s.denied = true; s.mu.Unlock() }

// Count is how many requests had that start ("PATCH /files").
func (s *Server) Count(start string) (n int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, r := range s.reqs {
		if strings.HasPrefix(r, start) {
			n++
		}
	}
	return n
}

func (s *Server) binned(f *File) bool {
	for f != nil {
		if f.Trashed {
			return true
		}
		f = s.files[f.Parent]
	}
	return false
}

func (s *Server) json(f *File) map[string]any {
	m := map[string]any{"id": f.ID, "name": f.Name, "mimeType": f.Mime, "trashed": s.binned(f), "version": strconv.Itoa(f.version),
		"modifiedTime": f.Modified.UTC().Format("2006-01-02T15:04:05.000Z"), "capabilities": map[string]any{"canEdit": !f.NoEdit},
		"webViewLink": "https://drive.example/" + f.ID}
	if f.Parent != "" {
		m["parents"] = []string{f.Parent}
	}
	if !strings.HasPrefix(f.Mime, "application/vnd.google-apps.") {
		h := md5.Sum(f.Data)
		m["md5Checksum"], m["size"] = hex.EncodeToString(h[:]), strconv.Itoa(len(f.Data))
	}
	return m
}

func fail(w http.ResponseWriter, code int, reason, location string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]any{"code": code, "message": reason,
		"errors": []any{map[string]any{"reason": reason, "location": location}}}})
}

var query = regexp.MustCompile(`^'((?:[^'\\]|\\.)*)' in parents and name = '((?:[^'\\]|\\.)*)' and trashed = false$`)

func (s *Server) serve(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.reqs = append(s.reqs, r.Method+" "+r.URL.Path)
	if r.URL.Path == "/token" {
		s.token(w, r)
		return
	}
	if s.access != "" && !strings.HasPrefix(r.URL.Path, "/session/") && r.Header.Get("Authorization") != "Bearer "+s.access {
		fail(w, 401, "authError", "Authorization")
		return
	}
	if s.limited > 0 {
		s.limited--
		fail(w, 403, "rateLimitExceeded", "")
		return
	}
	ok := func(v any) { w.Header().Set("Content-Type", "application/json"); _ = json.NewEncoder(w).Encode(v) }
	if id, is := strings.CutPrefix(r.URL.Path, "/session/"); is {
		s.serveSession(w, r, id)
		return
	}
	meta := map[string]any{}
	if strings.HasPrefix(r.Header.Get("Content-Type"), "application/json") {
		if json.NewDecoder(r.Body).Decode(&meta) != nil {
			fail(w, 400, "parseError", "")
			return
		}
	}
	p, upload := strings.CutPrefix(r.URL.Path, "/upload")
	seg := strings.Split(strings.TrimPrefix(p, "/"), "/")
	var f *File
	if seg[0] == "files" && len(seg) > 1 && seg[1] != "generateIds" {
		id := seg[1]
		if id == "root" {
			id = "root0"
		}
		if f = s.files[id]; f == nil {
			fail(w, 404, "notFound", "fileId")
			return
		}
	}
	switch {
	case upload && r.FormValue("uploadType") == "resumable":
		s.n++
		id := fmt.Sprintf("s%d", s.n)
		ss := &session{meta: meta}
		if f != nil {
			ss.id, ss.replaces = f.ID, true
		}
		s.sessions[id] = ss
		w.Header().Set("Location", s.URL+"/session/"+id)
	case upload && f != nil: // uploadType=media
		b, _ := io.ReadAll(r.Body)
		f.Modified = s.tick()
		s.setData(f, b)
		ok(s.json(f))
	case p == "/about":
		ok(map[string]any{"user": map[string]any{"displayName": "Tester"}, "storageQuota": map[string]any{"limit": "1000000", "usage": "400", "usageInDrive": "300"}})
	case p == "/changes/startPageToken":
		ok(map[string]any{"startPageToken": strconv.Itoa(len(s.log))})
	case p == "/changes":
		s.changes(w, r, ok)
	case p == "/files/generateIds":
		s.n++
		ok(map[string]any{"ids": []string{fmt.Sprintf("1G%03dgen", 999-s.n)}, "space": "drive", "kind": "drive#generatedIds"})
	case p == "/files" && r.Method == http.MethodGet:
		s.list(w, r, ok)
	case p == "/files" && r.Method == http.MethodPost:
		mime, _ := meta["mimeType"].(string)
		if mime == "" {
			mime = "application/octet-stream"
		}
		parent := "root0"
		if ps, is := meta["parents"].([]any); is {
			parent = ps[0].(string)
		}
		name, _ := meta["name"].(string)
		id, _ := meta["id"].(string) // (one from generateIds: a create sent again finds it taken)
		if id != "" && s.files[id] != nil {
			fail(w, 409, "fileIdInUse", "id")
			return
		}
		if id == "" {
			id = s.add(parent, name, mime, nil, s.given(meta))
		} else {
			s.addAs(id, parent, name, mime, nil, s.given(meta))
		}
		if s.loseCreate {
			s.loseCreate = false
			if hj, is := w.(http.Hijacker); is {
				if c, _, err := hj.Hijack(); err == nil {
					c.Close()
				}
			}
			return
		}
		ok(s.json(s.files[id]))
	case f != nil && len(seg) == 2 && r.Method == http.MethodPatch:
		s.patch(w, r, f, meta, ok)
	case f != nil && len(seg) == 2 && r.Method == http.MethodGet && r.FormValue("alt") == "media":
		if strings.HasPrefix(f.Mime, "application/vnd.google-apps.") {
			fail(w, 403, "fileNotDownloadable", "alt")
			return
		}
		http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(f.Data))
	case f != nil && len(seg) == 2 && r.Method == http.MethodGet:
		ok(s.json(f))
	case f != nil && seg[2] == "permissions":
		ok(map[string]any{"id": "anyoneWithLink"})
	case f != nil && seg[2] == "revisions" && len(seg) == 3:
		var vs []any
		for _, v := range f.revs {
			vs = append(vs, map[string]any{"id": v.id, "modifiedTime": v.at.Format(time.RFC3339), "size": strconv.Itoa(len(v.data)), "lastModifyingUser": map[string]any{"displayName": "Tester"}})
		}
		ok(map[string]any{"revisions": vs})
	case f != nil && seg[2] == "revisions":
		for _, v := range f.revs {
			if v.id == seg[3] {
				_, _ = w.Write(v.data)
				return
			}
		}
		fail(w, 404, "notFound", "")
	default:
		fail(w, 404, "noRoute", r.URL.Path)
	}
}

func (s *Server) given(meta map[string]any) time.Time {
	if v, ok := meta["modifiedTime"].(string); ok {
		if t, err := time.Parse(time.RFC3339, v); err == nil {
			return t
		}
	}
	return s.tick()
}

func (s *Server) patch(w http.ResponseWriter, r *http.Request, f *File, meta map[string]any, ok func(any)) {
	if v, is := meta["trashed"].(bool); is {
		f.Trashed = v
		s.touch(f)
		if !v { // back: everything under it is reported too
			for _, c := range s.files {
				for p := s.files[c.Parent]; p != nil; p = s.files[p.Parent] {
					if p == f {
						s.log = append(s.log, c.ID)
						break
					}
				}
			}
		}
		ok(s.json(f))
		return
	}
	if v, is := meta["name"].(string); is {
		f.Name = v
	}
	if add := r.FormValue("addParents"); add != "" {
		if r.FormValue("removeParents") != f.Parent {
			fail(w, 403, "cannotAddParent", "")
			return
		}
		f.Parent = add
	}
	f.Modified = s.given(meta)
	s.touch(f)
	ok(s.json(f))
}

func page[T any](all []T, at, size int) (part []T, next int) {
	at = min(at, len(all))
	end := min(at+size, len(all))
	if end < len(all) {
		next = end
	}
	return all[at:end], next
}

func (s *Server) list(w http.ResponseWriter, r *http.Request, ok func(any)) {
	q := query.FindStringSubmatch(r.FormValue("q"))
	if q == nil && r.FormValue("q") != "trashed = false" {
		fail(w, 400, "invalid", "q")
		return
	}
	un := strings.NewReplacer(`\'`, `'`, `\\`, `\`).Replace
	var fs []*File
	for _, f := range s.files {
		if f.ID == "root0" || s.binned(f) || (q != nil && (f.Parent != un(q[1]) || !strings.EqualFold(f.Name, un(q[2])))) {
			continue
		}
		fs = append(fs, f)
	}
	slices.SortFunc(fs, func(a, b *File) int { return strings.Compare(a.ID, b.ID) })
	at := 0
	if v := r.FormValue("pageToken"); v != "" {
		n, err := strconv.Atoi(strings.TrimPrefix(v, "p"))
		if err != nil {
			fail(w, 400, "invalid", "pageToken")
			return
		}
		at = n
	}
	size := s.PageSize
	if q != nil {
		size = 100
	}
	part, next := page(fs, at, size)
	out := map[string]any{}
	js := []any{}
	for _, f := range part {
		js = append(js, s.json(f))
	}
	out["files"] = js
	if next > 0 {
		out["nextPageToken"] = "p" + strconv.Itoa(next)
	}
	ok(out)
}

func (s *Server) changes(w http.ResponseWriter, r *http.Request, ok func(any)) {
	at, err := strconv.Atoi(r.FormValue("pageToken"))
	if err != nil || s.denied {
		s.denied = false
		fail(w, 400, "invalid", "pageToken")
		return
	}
	// (each item once, at its last change)
	type entry struct{ at, id string }
	var all []entry
	for i := at; i < len(s.log); i++ {
		if !slices.Contains(s.log[i+1:], s.log[i]) {
			all = append(all, entry{strconv.Itoa(i + 1), s.log[i]})
		}
	}
	js, out := []any{}, map[string]any{}
	for i, e := range all {
		if i == s.PageSize {
			out["nextPageToken"] = all[i-1].at
			break
		}
		if f := s.files[e.id]; f != nil {
			js = append(js, map[string]any{"changeType": "file", "fileId": e.id, "removed": false, "file": s.json(f)})
		} else {
			js = append(js, map[string]any{"changeType": "file", "fileId": e.id, "removed": true})
		}
	}
	if out["nextPageToken"] == nil {
		out["newStartPageToken"] = strconv.Itoa(len(s.log))
	}
	out["changes"] = js
	ok(out)
}

var contentRange = regexp.MustCompile(`^bytes (\d+)-(\d+)/(\d+)$`)

func (s *Server) serveSession(w http.ResponseWriter, r *http.Request, id string) {
	if r.Header.Get("Authorization") != "" {
		fail(w, 400, "tokenSentToASession", "")
		return
	}
	ss := s.sessions[id]
	if ss == nil {
		w.WriteHeader(404)
		return
	}
	if r.Method == http.MethodDelete {
		delete(s.sessions, id)
		w.WriteHeader(499)
		return
	}
	more := func() {
		if len(ss.data) > 0 {
			w.Header().Set("Range", fmt.Sprintf("bytes=0-%d", len(ss.data)-1))
		}
		w.WriteHeader(http.StatusPermanentRedirect)
	}
	whole := func() {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(s.json(s.files[ss.done]))
	}
	if r.Header.Get("Content-Range") == "bytes */*" {
		if ss.done != "" {
			whole()
		} else {
			more()
		}
		return
	}
	m := contentRange.FindStringSubmatch(r.Header.Get("Content-Range"))
	if m == nil {
		fail(w, 400, "badRange", "")
		return
	}
	b, _ := io.ReadAll(r.Body)
	if f := s.failChunk; f != nil {
		s.failChunk = nil
		s.mu.Unlock()
		f()
		s.mu.Lock()
		w.WriteHeader(503)
		return
	}
	if f := s.onChunk; f != nil {
		s.onChunk = nil
		s.mu.Unlock()
		f()
		s.mu.Lock()
	}
	from, _ := strconv.Atoi(m[1])
	total, _ := strconv.Atoi(m[3])
	if from > len(ss.data) {
		w.WriteHeader(503)
		return
	}
	if from+len(b) > len(ss.data) {
		b = append(ss.data[:from:from], b...)
		if len(b) < total {
			b = b[:len(b)/(256<<10)*(256<<10)] // (only whole units are kept)
		}
		ss.data = b
	}
	if len(ss.data) < total {
		more()
		return
	}
	if ss.replaces {
		f := s.files[ss.id]
		f.Modified = s.given(ss.meta)
		s.setData(f, ss.data)
		ss.done = f.ID
	} else {
		name, _ := ss.meta["name"].(string)
		ss.done = s.add(ss.meta["parents"].([]any)[0].(string), name, "application/octet-stream", ss.data, s.given(ss.meta))
	}
	if s.loseLast {
		s.loseLast = false
		if hj, is := w.(http.Hijacker); is {
			if c, _, err := hj.Hijack(); err == nil {
				c.Close()
			}
		}
		return
	}
	whole()
}

// Remove deletes a file for good, as emptying the bin does.
func (s *Server) Remove(id string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.files, id)
	s.log = append(s.log, id)
}

// RequireLogin makes the API take only tokens of /token (code "c0de", refresh token "rt").
func (s *Server) RequireLogin() { s.mu.Lock(); s.access = "none yet"; s.mu.Unlock() }

// Revoke makes the refresh token refused and the access token expire.
func (s *Server) Revoke() { s.mu.Lock(); s.revoked, s.access = true, "expired"; s.mu.Unlock() }

func (s *Server) token(w http.ResponseWriter, r *http.Request) {
	refuse := func(code string) {
		w.WriteHeader(400)
		_, _ = fmt.Fprintf(w, `{"error":%q,"error_description":"x"}`, code)
	}
	switch {
	case r.PostFormValue("client_id") != s.ClientID || r.PostFormValue("client_secret") != s.ClientSecret:
		refuse("invalid_client")
	case r.PostFormValue("grant_type") == "authorization_code" && r.PostFormValue("code") == "c0de" && len(r.PostFormValue("code_verifier")) >= 43,
		r.PostFormValue("grant_type") == "refresh_token" && r.PostFormValue("refresh_token") == "rt" && !s.revoked:
		s.n++
		s.access = fmt.Sprintf("at%d", s.n)
		refresh := ""
		if r.PostFormValue("code") != "" {
			refresh, s.revoked = `"refresh_token":"rt",`, false
		}
		scope := s.Scope
		if scope == "" {
			scope = "https://www.googleapis.com/auth/drive"
		}
		_, _ = fmt.Fprintf(w, `{"access_token":%q,%s"expires_in":3599,"scope":%q}`, s.access, refresh, scope)
	default:
		refuse("invalid_grant")
	}
}
