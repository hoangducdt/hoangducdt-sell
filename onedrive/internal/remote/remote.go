// Package remote is what the daemon needs of a cloud drive, whoever runs it: the sync, the queue, the cache
// and the control socket speak to a Drive and never see a provider's URLs, JSON, hashes or HTTP statuses
// (docs/6.160.1-remote-drive.md). graph.Client is OneDrive's.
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

// Ref names an item: IDs as the provider normalises them (one item, one key).
type Ref struct{ DriveID, ID string }

// Item is a file or folder in the cloud.
type Item struct {
	DriveID, ID           string
	ParentDrive, ParentID string // "" for the root
	Name                  string
	Size                  int64
	MTime                 time.Time
	ETag                  string // changes with anything
	CTag                  string // changes with the content only (not on rename / move)
	Hash                  string // of the content, as Hasher.Text gives it; "" when not known
	Dir, Root             bool
	ReadOnly              bool // cannot be changed from here (a link to an online document, no right to edit)
	Deleted               bool // (Changes only) gone, or in the recycle bin: only its IDs count
	Hidden                bool // never shown here (not a file that can be read, malware)
	Link                  Ref  // a folder of another drive placed in this one; zero: none
}

// Names are a drive's rules for file names.
type Names interface {
	// Check returns why the drive does not take name (names.ErrInvalid), or nil.
	Check(name string) error
	// Same reports whether two names are one to the drive.
	Same(a, b string) bool
	// Distinct is how an item shows when its folder has another of that name: always the same for the same
	// item, and taken back to name by Move. (name itself: the drive never has two.)
	Distinct(name, id string) string
}

// Scope is what Changes lists: the user's own drive, or a folder another drive shares with them.
type Scope struct {
	DriveID string // "" for the own drive as long as it is not known
	ItemID  string // the shared folder; "" for the own drive
}

// Page is a part of the changes: either Next (more: pass it as the next cursor) or Final (all told: the
// cursor to ask with next time). Both are the provider's own, kept as they are.
type Page struct {
	Items       []Item
	Next, Final string
}

// Account is whose drive it is and its space.
type Account struct {
	DriveID, Kind, Owner   string
	Total, Used, Remaining int64
	State                  string // the provider's word for the space left
}

// Target is where an upload goes: over Item, or (Item.ID "") a new file Name in Parent — never over one that
// is there already (ErrNameTaken).
type Target struct {
	Item, Parent Ref
	Name         string
	MTime        time.Time
	CTag         string // of the version replaced: another one there when the upload ends → ErrChanged
}

// Body is content on its way; the caller closes it.
type Body struct {
	io.ReadCloser
	Whole bool // the range was ignored: the file comes from its start to its end
}

// Hasher computes the provider's content hash.
type Hasher interface {
	io.Writer
	Text() string // as Item.Hash
}

// Drive is a cloud drive. Safe for concurrent use. Errors: NetError when no answer came, the context's when
// cancelled, ErrNeedLogin when signed out, and the ones below (errors.Is) where a caller acts on them.
type Drive interface {
	// Name is the provider as the user knows it ("OneDrive").
	Name() string
	// Limits are the speed limits file contents pass through each way: uploads here, downloads by the
	// reader of the Body.
	Limits() (up, down *limit.Limiter)
	// Names are the drive's rules for file names.
	Names() Names
	Account(ctx context.Context) (*Account, error)

	// Changes lists what changed since cursor ("": everything there is). ErrResync: the cursor is too old,
	// list from the start.
	Changes(ctx context.Context, s Scope, cursor string) (*Page, error)
	Get(ctx context.Context, r Ref) (*Item, error)
	// Child finds an item by its name in a folder.
	Child(ctx context.Context, parent Ref, name string) (*Item, error)
	// WebURL is the item's page in a browser.
	WebURL(ctx context.Context, r Ref) (string, error)

	// Open reads bytes [from, to) of a file.
	Open(ctx context.Context, r Ref, from, to int64) (*Body, error)
	NewHash() Hasher

	// Mkdir makes a folder; ErrNameTaken when the name is there already.
	Mkdir(ctx context.Context, parent Ref, name string) (*Item, error)
	// Move gives an item a name and a folder.
	Move(ctx context.Context, r, parent Ref, name string) (*Item, error)
	Delete(ctx context.Context, r Ref) error

	// PutEmpty uploads a file of no bytes; any other goes through a session.
	PutEmpty(ctx context.Context, t Target) (*Item, error)
	// ChunkUnit: every chunk but the last is a multiple of it.
	ChunkUnit() int64
	// StartUpload opens a session; what it returns is kept across restarts.
	StartUpload(ctx context.Context, t Target) (session string, err error)
	// UploadOffset asks where a session is; -1: it does not say. The item when the file is whole already (the
	// answer to its last chunk was lost). ErrSessionExpired: start another.
	UploadOffset(ctx context.Context, session string) (int64, *Item, error)
	// UploadChunk sends data, which starts at off in a file of total bytes: the item once the file is
	// whole, nil when more is wanted. ErrSessionExpired; ErrOffset: ask UploadOffset.
	UploadChunk(ctx context.Context, session string, data []byte, off, total int64) (*Item, error)
	CancelUpload(ctx context.Context, session string) error
}

// What only some drives can do: the daemon asks with a type assertion and tells the user when they cannot.
type (
	// Sharer makes a link anyone holding it can open (edit: and change).
	Sharer interface {
		Share(ctx context.Context, r Ref, edit bool) (url string, err error)
	}
	// Restorer brings a deleted item back to where it was; ErrNotFound: no longer in the recycle bin.
	Restorer interface {
		Restore(ctx context.Context, r Ref) error
	}
	// Versioner keeps a file's earlier versions, newest first (the first: the file as it is).
	Versioner interface {
		Versions(ctx context.Context, r Ref) ([]Version, error)
		OpenVersion(ctx context.Context, r Ref, version string) (io.ReadCloser, error)
		RestoreVersion(ctx context.Context, r Ref, version string) error
	}
)

// Version is one version of a file.
type Version struct {
	ID    string
	MTime time.Time
	Size  int64
	By    string
}

// Prompt is what the user needs to sign in: a page to open and, for some providers, a code to type there.
type Prompt struct {
	URL, Code string
	ExpiresIn int // seconds
}

var (
	ErrNotFound       = errors.New("remote: not found")
	ErrNameTaken      = errors.New("remote: the name is taken")
	ErrChanged        = errors.New("remote: changed in the cloud during the upload")
	ErrFull           = errors.New("remote: no space left")
	ErrResync         = errors.New("remote: the cursor is too old")
	ErrSessionExpired = errors.New("remote: the upload session expired")
	ErrOffset         = errors.New("remote: not the bytes the session expects")

	// ErrNeedLogin: no saved login, or the provider refused it. The shell shows "sign-in needed".
	ErrNeedLogin = errors.New("auth: sign-in needed")
	// ErrDeclined: the user declined the consent screen.
	ErrDeclined = errors.New("auth: sign-in declined")
	// ErrExpired: the sign-in ran out before the user finished.
	ErrExpired = errors.New("auth: sign-in code expired")
	// ErrAppRevoked: the provider no longer takes the application signing in (Google: the project's client
	// withdrawn — invalid_client): one's own application is the way out; signing in again does not help (R2-02)
	ErrAppRevoked = errors.New("the application used to sign in is no longer accepted: use one's own (gdrive-client.json)")
	// ErrKeyringLocked: the login is in the keyring, which cannot be read now (locked, or secret-tool gone):
	// tried again, shown as such (audit 6.160.8 R4-F3) — not offline, not a sign-in needed
	ErrKeyringLocked = errors.New("auth: the keyring is locked")
	// ErrScope: signed in, without access to the drive granted (Google: its box left unticked on the consent
	// page) — said apart from a failure (audit 6.160.8 R1-17)
	ErrScope = errors.New("signed in, but access to Google Drive was not granted: tick the Drive box on the consent screen")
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

// IsOffline reports whether err means the network (not the server, not the caller) failed.
func IsOffline(err error) bool {
	var ne *NetError
	return errors.As(err, &ne)
}

// IsCanceled reports a caller cancellation or deadline, which is neither offline nor a server failure.
func IsCanceled(err error) bool {
	return errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded)
}
