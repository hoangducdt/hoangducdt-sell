package graph

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// NetError: the request never got an HTTP answer (no route, DNS, refused, reset, timeout, TLS). The
// daemon treats it as "offline", a state, not as a failure of the item being transferred.
type NetError struct{ Err error }

// Error leaves out the URL's query: a download or upload URL carries its pre-authenticated token
// (tempauth=…), which the status, Settings and the log would show (6.159.13).
func (e *NetError) Error() string {
	var ue *url.Error
	if errors.As(e.Err, &ue) {
		u := ue.URL
		if p, err := url.Parse(u); err == nil {
			p.RawQuery, p.Fragment, p.User = "", "", nil
			u = p.String()
		} else if i := strings.IndexAny(u, "?#"); i >= 0 {
			u = u[:i]
		}
		return fmt.Sprintf("network: %s %q: %v", ue.Op, u, ue.Err)
	}
	return "network: " + e.Err.Error()
}
func (e *NetError) Unwrap() error { return e.Err }

// APIError: the server answered with a status the caller must handle (4xx), or kept failing (5xx, 429)
// after every retry.
type APIError struct {
	Status     int
	Code       string        // Graph's error.code, e.g. "itemNotFound", "resyncRequired", "invalid_grant"
	Message    string        // error.message or error_description
	RetryAfter time.Duration // from the last Retry-After header, 0 if none
}

func (e *APIError) Error() string {
	s := fmt.Sprintf("graph: HTTP %d", e.Status)
	if e.Code != "" {
		s += " " + e.Code
	}
	if e.Message != "" {
		s += ": " + e.Message
	}
	return s
}

// IsOffline reports whether err means the network (not the server, not the caller) failed.
func IsOffline(err error) bool {
	var ne *NetError
	return errors.As(err, &ne)
}

// IsServer reports a server-side failure that outlived the retries (5xx, 429).
func IsServer(err error) bool {
	var ae *APIError
	return errors.As(err, &ae) && (ae.Status >= 500 || ae.Status == http.StatusTooManyRequests)
}

// StatusOf returns the HTTP status of an *APIError in err's chain, or 0.
func StatusOf(err error) int {
	var ae *APIError
	if errors.As(err, &ae) {
		return ae.Status
	}
	return 0
}

// IsCanceled reports a caller cancellation or deadline, which is neither offline nor a server failure.
func IsCanceled(err error) bool {
	return errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded)
}

// ParseError reads Graph's {"error":{"code","message"}} or the identity platform's
// {"error":"…","error_description":"…"} from an error body; anything else keeps only the status.
func ParseError(status int, body []byte) *APIError {
	e := &APIError{Status: status}
	var g struct {
		Error json.RawMessage `json:"error"`
		Desc  string          `json:"error_description"`
	}
	if json.Unmarshal(body, &g) != nil || len(g.Error) == 0 {
		return e
	}
	var inner struct{ Code, Message string }
	if json.Unmarshal(g.Error, &inner) == nil {
		e.Code, e.Message = inner.Code, inner.Message
	} else {
		var code string
		if json.Unmarshal(g.Error, &code) == nil {
			e.Code, e.Message = code, g.Desc
		}
	}
	return e
}
