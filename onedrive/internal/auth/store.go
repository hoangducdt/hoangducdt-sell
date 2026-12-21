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

type Token struct {
	AccessToken  string    `json:"access_token"`
	RefreshToken string    `json:"refresh_token"`
	Expiry       time.Time `json:"expiry"`
	Scope        string    `json:"scope,omitempty"`
	InKeyring    bool      `json:"in_keyring,omitempty"`
}

type Store struct {
	Path    string
	Keyring Keyring
	Warn    func(string)
}

type Keyring interface {
	Get() (string, error)
	Set(secret string) error
	Delete() error
}

var ErrLocked = remote.ErrKeyringLocked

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

func (s Store) Save(t *Token) error {
	if s.Keyring != nil {
		old, err := s.Keyring.Get()
		if err == nil && old != t.RefreshToken {
			err = s.Keyring.Set(t.RefreshToken)
		}
		if err == nil {
			t = &Token{Scope: t.Scope, InKeyring: true}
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

func (s Store) Delete() error {
	var kerr error
	if s.Keyring != nil {
		var t Token
		b, _ := os.ReadFile(s.Path)
		inKeyring := json.Unmarshal(b, &t) == nil && t.InKeyring
		if err := s.Keyring.Delete(); err != nil && inKeyring {
			kerr = fmt.Errorf("auth: signed out, but the keyring kept its copy: %w", err)
		}
	}
	if err := os.Remove(s.Path); err != nil && !errors.Is(err, os.ErrNotExist) {
		return errors.Join(err, kerr)
	}
	return kerr
}
