package graph

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"sell-onedrive/internal/remote"
)

// NetError: no HTTP answer came (remote.NetError).
type NetError = remote.NetError

// APIError: the server answered with a status the caller must handle (4xx), or kept failing (5xx, 429)
// after every retry.
type APIError struct {
	Status     int
	Code       string        // Graph's error.code, e.g. "itemNotFound", "resyncRequired", "invalid_grant"
	Message    string        // error.message or error_description
	Kind       error         // its meaning (remote.Err…), when the status does not tell it
	Service    string        // who answered ["graph"]
	RetryAfter time.Duration // from the last Retry-After header, 0 if none
}

func (e *APIError) Error() string {
	service := e.Service
	if service == "" {
		service = "graph"
	}
	s := fmt.Sprintf("%s: HTTP %d", service, e.Status)
	if e.Code != "" {
		s += " " + e.Code
	}
	if e.Message != "" {
		s += ": " + e.Message
	}
	return s
}

// IsOffline reports whether err means the network failed.
func IsOffline(err error) bool { return remote.IsOffline(err) }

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

// IsCanceled reports a caller cancellation or deadline.
func IsCanceled(err error) bool { return remote.IsCanceled(err) }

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
