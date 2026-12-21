package graph

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"sell-onedrive/internal/remote"
)

type NetError = remote.NetError

type APIError struct {
	Status     int
	Code       string
	Message    string
	Kind       error
	Service    string
	RetryAfter time.Duration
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

func IsOffline(err error) bool { return remote.IsOffline(err) }

func IsServer(err error) bool {
	var ae *APIError
	return errors.As(err, &ae) && (ae.Status >= 500 || ae.Status == http.StatusTooManyRequests)
}

func StatusOf(err error) int {
	var ae *APIError
	if errors.As(err, &ae) {
		return ae.Status
	}
	return 0
}

func IsCanceled(err error) bool { return remote.IsCanceled(err) }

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
