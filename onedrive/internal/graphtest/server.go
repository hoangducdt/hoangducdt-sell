// Package graphtest is a fake Microsoft Graph + identity platform (httptest) for every test of the daemon:
// no test ever talks to Microsoft. It serves the device-code login and refresh grants of the consumers
// authority, /me/drive behind bearer tokens, scripted answers per "METHOD /path", and custom handlers.
package graphtest

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"time"
)

// Response is one scripted answer.
type Response struct {
	Status int
	Header map[string]string
	Body   string
	Delay  time.Duration // wait before answering (concurrency tests)
}

// Recorded is one request the server saw.
type Recorded struct {
	Method, Path, Query, Auth, Body string
	ProtoMajor                      int
}

// Server is the fake. Set the exported knobs before the requests they affect.
type Server struct {
	*httptest.Server

	ClientID      string // the only client_id the identity endpoints accept
	DeviceCode    string
	UserCode      string
	PendingPolls  int           // device-code polls answered authorization_pending before the token
	SlowDownPolls int           // then polls answered slow_down
	Decline       bool          // the user declined: authorization_declined
	KeepRefresh   bool          // refresh grants return no new refresh token (the old one stays valid)
	AccessTTL     int           // expires_in of issued tokens, seconds [3600]
	WriteDelay    time.Duration // each PUT of file contents waits this long (parallel transfer tests)
	DriveJSON     string

	mu          sync.Mutex
	scripts     map[string][]Response
	handlers    map[string]http.HandlerFunc
	requests    []Recorded
	inflight    int
	maxInflight int
	issued      int
	access      map[string]bool
	refresh     map[string]bool
	refreshes   int
	polls       int
	drives      map[string]*Drive
	me          *Drive
	served      int64
	authLeaks   int

	// IgnoreRange: download URLs answer 200 with the whole file even when asked for a range.
	IgnoreRange bool
	// CutAfter / StallAfter: once download URLs have sent this many bytes in all (0: never), the connection
	// breaks / the body stops coming (until the client gives up) — a dropped or dead connection.
	CutAfter, StallAfter int64
	// Locked: item IDs whose deletion answers 423 (open somewhere).
	Locked map[string]bool
	// Puts, Chunks, Deletes count simple uploads, session chunks and deletions that reached the fake.
	Puts, Chunks, Deletes int

	sessions map[string]*session
	nsess    int
	expired  bool
}

// New starts a fake server; it is closed when the test ends (t.Cleanup).
func New(t interface{ Cleanup(func()) }) *Server {
	s := &Server{
		ClientID:   "00000000-0000-0000-0000-00000000c1d0",
		DeviceCode: "device-code-1",
		UserCode:   "ABCD-EFGH",
		AccessTTL:  3600,
		DriveJSON:  `{"id":"0123456789abcdef","driveType":"personal","owner":{"user":{"displayName":"Test User"}},"quota":{"total":1099511627776,"used":1073741824,"remaining":1098437885952,"state":"normal"}}`,
		scripts:    map[string][]Response{},
		handlers:   map[string]http.HandlerFunc{},
		access:     map[string]bool{},
		refresh:    map[string]bool{},
	}
	s.Server = httptest.NewServer(http.HandlerFunc(s.serve))
	t.Cleanup(s.Close)
	return s
}

// GraphURL is the base URL to give the graph client (…/v1.0).
func (s *Server) GraphURL() string { return s.URL + "/v1.0" }

// AuthorityURL is the identity authority to give the login flow (…/consumers).
func (s *Server) AuthorityURL() string { return s.URL + "/consumers" }

// Script queues answers for "METHOD /path" (path without query), served in order; once used up the
// server answers 500 "script exhausted".
func (s *Server) Script(key string, rs ...Response) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.scripts[key] = append(s.scripts[key], rs...)
}

// Handle serves "METHOD /path" with h (after scripts of the same key run out).
func (s *Server) Handle(key string, h http.HandlerFunc) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.handlers[key] = h
}

// Requests returns a copy of every request seen so far.
func (s *Server) Requests() []Recorded {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]Recorded(nil), s.requests...)
}

// Count returns how many requests matched "METHOD /path".
func (s *Server) Count(key string) int {
	n := 0
	for _, r := range s.Requests() {
		if r.Method+" "+r.Path == key {
			n++
		}
	}
	return n
}

// MaxInflight is the most requests the server was handling at once.
func (s *Server) MaxInflight() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.maxInflight
}

// Refreshes counts refresh_token grants that succeeded.
func (s *Server) Refreshes() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.refreshes
}

// ExpireAccess makes an issued access token answer 401 from now on (as when it expired early).
func (s *Server) ExpireAccess(tok string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.access, tok)
}

// RevokeRefresh makes a refresh token answer invalid_grant (password changed, consent revoked).
func (s *Server) RevokeRefresh(tok string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.refresh, tok)
}

// Issue mints a valid token pair, as if a login had happened.
func (s *Server) Issue() (access, refresh string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.issueLocked()
}

func (s *Server) issueLocked() (string, string) {
	s.issued++
	a, r := fmt.Sprintf("access-%d", s.issued), fmt.Sprintf("refresh-%d", s.issued)
	s.access[a], s.refresh[r] = true, true
	return a, r
}

func (s *Server) serve(w http.ResponseWriter, r *http.Request) {
	_ = r.ParseForm()
	s.mu.Lock()
	s.requests = append(s.requests, Recorded{Method: r.Method, Path: r.URL.Path, Query: r.URL.RawQuery,
		Auth: r.Header.Get("Authorization"), Body: r.PostForm.Encode(), ProtoMajor: r.ProtoMajor})
	s.inflight++
	s.maxInflight = max(s.maxInflight, s.inflight)
	key := r.Method + " " + r.URL.Path
	var scripted *Response
	if q := s.scripts[key]; len(q) > 0 {
		scripted, s.scripts[key] = &q[0], q[1:]
	} else if _, had := s.scripts[key]; had && s.handlers[key] == nil {
		scripted = &Response{Status: 500, Body: `{"error":{"code":"scriptExhausted","message":"script exhausted"}}`}
	}
	h := s.handlers[key]
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		s.inflight--
		s.mu.Unlock()
	}()

	switch {
	case scripted != nil:
		if scripted.Delay > 0 {
			time.Sleep(scripted.Delay)
		}
		for k, v := range scripted.Header {
			w.Header().Set(k, v)
		}
		w.WriteHeader(scripted.Status)
		_, _ = w.Write([]byte(scripted.Body))
	case h != nil:
		h(w, r)
	case key == "POST /consumers/oauth2/v2.0/devicecode":
		s.deviceCode(w, r)
	case key == "POST /consumers/oauth2/v2.0/token":
		s.token(w, r)
	case key == "GET /v1.0/me/drive":
		if !s.authorized(r) {
			graphError(w, 401, "InvalidAuthenticationToken", "Access token has expired or is not yet valid.")
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(s.DriveJSON))
	default:
		if r.Method == http.MethodPut && s.WriteDelay > 0 { // (parallel transfers overlap; outside the lock)
			time.Sleep(s.WriteDelay)
		}
		s.mu.Lock()
		if r.Method == http.MethodGet && (s.routeContent(w, r) || s.serveDownload(w, r)) || s.routeWrite(w, r) {
			s.mu.Unlock()
			return
		}
		if d, top, ok := s.routeDelta(r.URL.Path); ok && r.Method == http.MethodGet {
			d.serveDelta(w, r, top) // (delta does not check the bearer token: the auth tests cover that)
			s.mu.Unlock()
			return
		}
		s.mu.Unlock()
		graphError(w, 404, "itemNotFound", "no route "+key)
	}
}

func (s *Server) authorized(r *http.Request) bool {
	tok, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	s.mu.Lock()
	defer s.mu.Unlock()
	return ok && s.access[tok]
}

func (s *Server) deviceCode(w http.ResponseWriter, r *http.Request) {
	if r.PostForm.Get("client_id") != s.ClientID {
		oauthError(w, 400, "unauthorized_client", "unknown client")
		return
	}
	if !strings.Contains(r.PostForm.Get("scope"), "offline_access") {
		oauthError(w, 400, "invalid_scope", "offline_access missing")
		return
	}
	writeJSON(w, map[string]any{
		"device_code": s.DeviceCode, "user_code": s.UserCode,
		"verification_uri": "https://example.invalid/devicelogin", "expires_in": 900, "interval": 5,
		"message": "To sign in, open https://example.invalid/devicelogin and enter the code " + s.UserCode,
	})
}

func (s *Server) token(w http.ResponseWriter, r *http.Request) {
	f := r.PostForm
	if f.Get("client_id") != s.ClientID {
		oauthError(w, 400, "unauthorized_client", "unknown client")
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	switch f.Get("grant_type") {
	case "urn:ietf:params:oauth:grant-type:device_code":
		if f.Get("device_code") != s.DeviceCode {
			oauthError(w, 400, "bad_verification_code", "unknown device code")
			return
		}
		s.polls++
		switch {
		case s.Decline:
			oauthError(w, 400, "authorization_declined", "the user declined")
			return
		case s.polls <= s.PendingPolls:
			oauthError(w, 400, "authorization_pending", "waiting for the user")
			return
		case s.polls <= s.PendingPolls+s.SlowDownPolls:
			oauthError(w, 400, "slow_down", "poll less often")
			return
		}
		a, rt := s.issueLocked()
		s.tokenJSON(w, a, rt)
	case "refresh_token":
		old := f.Get("refresh_token")
		if !s.refresh[old] {
			oauthError(w, 400, "invalid_grant", "AADSTS70000: the refresh token was revoked")
			return
		}
		s.refreshes++
		a, rt := s.issueLocked()
		if s.KeepRefresh {
			delete(s.refresh, rt)
			rt = ""
		} else {
			delete(s.refresh, old) // rotated: the old one is spent
		}
		s.tokenJSON(w, a, rt)
	default:
		oauthError(w, 400, "unsupported_grant_type", f.Get("grant_type"))
	}
}

func (s *Server) tokenJSON(w http.ResponseWriter, access, refresh string) {
	m := map[string]any{"token_type": "Bearer", "access_token": access, "expires_in": s.AccessTTL,
		"scope": "Files.ReadWrite Files.ReadWrite.All User.Read"}
	if refresh != "" {
		m["refresh_token"] = refresh
	}
	writeJSON(w, m)
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}

func graphError(w http.ResponseWriter, status int, code, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]string{"code": code, "message": msg}})
}

func oauthError(w http.ResponseWriter, status int, code, desc string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": code, "error_description": desc})
}
