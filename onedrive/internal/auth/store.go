package auth

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sell-onedrive/internal/remote"
	"time"
)

// Token is a login: kept in token.json of the account's state folder, mode 0600.
type Token struct {
	AccessToken  string    `json:"access_token"`
	RefreshToken string    `json:"refresh_token"`
	Expiry       time.Time `json:"expiry"`
	Scope        string    `json:"scope,omitempty"`
	InKeyring    bool      `json:"in_keyring,omitempty"` // the refresh token is in the keyring
}

// Store reads and writes the token file. With a Keyring the refresh token is kept there, and the file only
// says so; a keyring that does not work (none running, no secret-tool) leaves it in the file.
type Store struct {
	Path    string
	Keyring Keyring // nil: the file
	// Warn hears that the keyring failed and the login went into the file instead (0600; back in the keyring
	// at the next save that works) — audit 6.160.8 R2-05; nil: not said
	Warn func(string)
}

// Keyring keeps a secret for the user (the Secret Service: GNOME Keyring, KWallet…).
type Keyring interface {
	Get() (string, error) // "": none there; ErrLocked: not to be had now
	Set(secret string) error
	Delete() error
}

// ErrLocked: the keyring cannot be read now (locked, not started yet).
var ErrLocked = remote.ErrKeyringLocked

// Load returns the saved token, or ErrNeedLogin when there is none. A file readable by others is
// tightened back to 0600.
func (s Store) Load() (*Token, error) {
	st, err := os.Stat(s.Path)
	if errors.Is(err, os.ErrNotExist) {
		return nil, ErrNeedLogin
	}
	if err != nil {
		return nil, err
	}
	if st.Mode().Perm()&0o077 != 0 {
		if err := os.Chmod(s.Path, 0o600); err != nil {
			return nil, fmt.Errorf("auth: %s is readable by others and cannot be fixed: %w", s.Path, err)
		}
	}
	b, err := os.ReadFile(s.Path)
	if err != nil {
		return nil, err
	}
	var t Token
	if err := json.Unmarshal(b, &t); err != nil {
		return nil, fmt.Errorf("auth: %s: %w", s.Path, err)
	}
	if t.InKeyring && s.Keyring != nil {
		if t.RefreshToken, err = s.Keyring.Get(); err != nil {
			return nil, err
		}
	}
	if t.RefreshToken == "" {
		return nil, ErrNeedLogin
	}
	return &t, nil
}

// Save writes t atomically: a 0600 temporary file in the same directory (0700), synced, renamed over the
// old one, then the directory synced. A crash leaves either the old token or the new one, never half.
func (s Store) Save(t *Token) error {
	if s.Keyring != nil {
		old, err := s.Keyring.Get()
		if err == nil && old != t.RefreshToken {
			err = s.Keyring.Set(t.RefreshToken)
		}
		if err == nil {
			t = &Token{Scope: t.Scope, InKeyring: true} // (a copy: the caller's stays whole)
		} else if s.Warn != nil {
			s.Warn(fmt.Sprintf("the keyring did not take the login (%v): kept in %s for now (0600)", err, s.Path))
		}
	}
	dir := filepath.Dir(s.Path)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	b, err := json.MarshalIndent(t, "", "  ")
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(dir, ".token-*.tmp")
	if err != nil {
		return err
	}
	tmp := f.Name()
	ok := false
	defer func() {
		if !ok {
			f.Close()
			os.Remove(tmp)
		}
	}()
	if err := f.Chmod(0o600); err != nil {
		return err
	}
	if _, err := f.Write(append(b, '\n')); err != nil {
		return err
	}
	if err := f.Sync(); err != nil {
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	if err := os.Rename(tmp, s.Path); err != nil {
		return err
	}
	ok = true
	if d, err := os.Open(dir); err == nil {
		_ = d.Sync()
		d.Close()
	}
	return nil
}

// Delete removes the login (sign out): the file, and the keyring's copy when the file says it is there. That
// copy not removed: signed out here all the same, and said (audit 6.160.8 R1-17: it was dropped, the sign-out
// reported done with the token left in the keyring).
func (s Store) Delete() error {
	var kerr error
	if s.Keyring != nil {
		var t Token
		b, _ := os.ReadFile(s.Path)
		inKeyring := json.Unmarshal(b, &t) == nil && t.InKeyring
		if err := s.Keyring.Delete(); err != nil && inKeyring { // (none there otherwise: nothing to say)
			kerr = fmt.Errorf("auth: signed out, but the keyring kept its copy: %w", err)
		}
	}
	if err := os.Remove(s.Path); err != nil && !errors.Is(err, os.ErrNotExist) {
		return errors.Join(err, kerr)
	}
	return kerr
}
