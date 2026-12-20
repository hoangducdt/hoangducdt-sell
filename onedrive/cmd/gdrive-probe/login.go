package main

import (
	"encoding/json"
	"io"
	"net/http"

	"sell-onedrive/internal/auth"
	"sell-onedrive/internal/gdrive"
	"sell-onedrive/internal/graph"
)

// google is the set of endpoints (tests point it at a fake server); the sign-in is the daemon's own.
type google struct {
	auth     auth.Google
	driveURL string
	http     *http.Client
}

func (g *google) do(req *http.Request, out any) error {
	resp, err := g.http.Do(req)
	if err != nil {
		return &graph.NetError{Err: err}
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return &graph.NetError{Err: err}
	}
	if resp.StatusCode >= 400 {
		return gdrive.ParseError(resp.StatusCode, b)
	}
	return json.Unmarshal(b, out)
}
