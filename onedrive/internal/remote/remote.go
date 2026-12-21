package remote

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/url"
	"strings"
	"time"

	"sell-onedrive/internal/limit"
)

type Ref struct{ DriveID, ID string }

type Item struct {
	DriveID, ID           string
	ParentDrive, ParentID string
	Name                  string
	Size                  int64
	MTime                 time.Time
	ETag                  string
	CTag                  string
	Hash                  string
	Dir, Root             bool
	ReadOnly              bool
	Deleted               bool
	Hidden                bool
	Link                  Ref
}

type Names interface {
	Check(name string) error
	Same(a, b string) bool
	Distinct(name, id string) string
}

type Scope struct {
	DriveID string
	ItemID  string
}

type Page struct {
	Items       []Item
	Next, Final string
}

type Account struct {
	DriveID, Kind, Owner   string
	Total, Used, Remaining int64
	State                  string
}

type Target struct {
	Item, Parent Ref
	Name         string
	MTime        time.Time
	CTag         string
}

type Body struct {
	io.ReadCloser
	Whole bool
}

type Hasher interface {
	io.Writer
	Text() string
}

type Drive interface {
	Name() string
	Limits() (up, down *limit.Limiter)
	Names() Names
	Account(ctx context.Context) (*Account, error)

	Changes(ctx context.Context, s Scope, cursor string) (*Page, error)
	Get(ctx context.Context, r Ref) (*Item, error)
	Child(ctx context.Context, parent Ref, name string) (*Item, error)
	WebURL(ctx context.Context, r Ref) (string, error)

	Open(ctx context.Context, r Ref, from, to int64) (*Body, error)
	NewHash() Hasher

	Mkdir(ctx context.Context, parent Ref, name string) (*Item, error)
	Move(ctx context.Context, r, parent Ref, name string) (*Item, error)
	Delete(ctx context.Context, r Ref) error

	PutEmpty(ctx context.Context, t Target) (*Item, error)
	ChunkUnit() int64
	StartUpload(ctx context.Context, t Target) (session string, err error)
	UploadOffset(ctx context.Context, session string) (int64, *Item, error)
	UploadChunk(ctx context.Context, session string, data []byte, off, total int64) (*Item, error)
	CancelUpload(ctx context.Context, session string) error
}

type (
	Sharer interface {
		Share(ctx context.Context, r Ref, edit bool) (url string, err error)
	}
	Restorer interface {
		Restore(ctx context.Context, r Ref) error
	}
	Versioner interface {
		Versions(ctx context.Context, r Ref) ([]Version, error)
		OpenVersion(ctx context.Context, r Ref, version string) (io.ReadCloser, error)
		RestoreVersion(ctx context.Context, r Ref, version string) error
	}
)

type Version struct {
	ID    string
	MTime time.Time
	Size  int64
	By    string
}

type Prompt struct {
	URL, Code string
	ExpiresIn int
}

var (
	ErrNotFound       = errors.New("remote: not found")
	ErrNameTaken      = errors.New("remote: the name is taken")
	ErrChanged        = errors.New("remote: changed in the cloud during the upload")
	ErrFull           = errors.New("remote: no space left")
	ErrResync         = errors.New("remote: the cursor is too old")
	ErrSessionExpired = errors.New("remote: the upload session expired")
	ErrOffset         = errors.New("remote: not the bytes the session expects")

	ErrNeedLogin     = errors.New("auth: sign-in needed")
	ErrDeclined      = errors.New("auth: sign-in declined")
	ErrExpired       = errors.New("auth: sign-in code expired")
	ErrAppRevoked    = errors.New("the application used to sign in is no longer accepted: use one's own (gdrive-client.json)")
	ErrKeyringLocked = errors.New("auth: the keyring is locked")
	ErrScope         = errors.New("signed in, but access to Google Drive was not granted: tick the Drive box on the consent screen")
)

type NetError struct{ Err error }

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

func IsOffline(err error) bool {
	var ne *NetError
	return errors.As(err, &ne)
}

func IsCanceled(err error) bool {
	return errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded)
}
