package keyring

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os/exec"
	"strings"
	"time"
)

var (
	ErrLocked = errors.New("the keyring is locked or not available")
	ErrLost   = errors.New("the key of the clipboard history is not in this keyring")
)

type SecretTool struct{ Ask bool }

var attrs = []string{"service", "hoangducdt-sell", "kind", "clip-store-key"}

func run(stdin string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, "secret-tool", append(args, attrs...)...)
	cmd.Stdin = strings.NewReader(stdin)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	out, err := cmd.Output()
	if err == nil {
		return string(out), nil
	}
	if ee := (*exec.ExitError)(nil); errors.As(err, &ee) && ee.ExitCode() == 1 && stderr.Len() == 0 {
		return "", nil
	}
	return "", fmt.Errorf("%w: %w %s", ErrLocked, err, strings.TrimSpace(stderr.String()))
}

func locked() bool {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "busctl", "--user", "get-property", "org.freedesktop.secrets",
		"/org/freedesktop/secrets/aliases/default", "org.freedesktop.Secret.Collection", "Locked").Output()
	return err == nil && strings.TrimSpace(string(out)) == "b true"
}

func (k SecretTool) Get() (string, error) {
	if !k.Ask && locked() {
		return "", ErrLocked
	}
	s, err := run("", "lookup")
	if err != nil {
		return "", err
	}
	if s != "" {
		return s, nil
	}
	if locked() {
		return "", ErrLocked
	}
	return "", ErrLost
}

func (k SecretTool) Set(secret string) error {
	if _, err := run(secret, "store", "--label=Hoàng Đức Sell: clipboard history"); err != nil {
		return err
	}
	if got, err := run("", "lookup"); err != nil || got != secret {
		return errors.Join(ErrLocked, errors.New("the keyring did not keep the key"), err)
	}
	return nil
}

func (k SecretTool) Delete() error {
	_, err := run("", "clear")
	return err
}
