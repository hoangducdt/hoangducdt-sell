package auth

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os/exec"
	"strings"
	"sync/atomic"
	"time"
)

type SecretTool struct {
	Account, Label string

	asked atomic.Bool
}

func (k *SecretTool) run(stdin string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, "secret-tool", append(args, "service", "hoangducdt-sell", "account", k.Account)...)
	cmd.Stdin = strings.NewReader(stdin)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	out, err := cmd.Output()
	if err != nil {
		if ee := (*exec.ExitError)(nil); errors.As(err, &ee) && ee.ExitCode() == 1 && stderr.Len() == 0 {
			return "", nil
		}
		return "", fmt.Errorf("auth: secret-tool: %w %s", err, strings.TrimSpace(stderr.String()))
	}
	return string(out), nil
}

func locked() bool {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "busctl", "--user", "get-property", "org.freedesktop.secrets",
		"/org/freedesktop/secrets/aliases/default", "org.freedesktop.Secret.Collection", "Locked").Output()
	return err == nil && strings.TrimSpace(string(out)) == "b true"
}

func (k *SecretTool) Get() (string, error) {
	if _, err := exec.LookPath("secret-tool"); err != nil {
		return "", errors.Join(ErrLocked, err)
	}
	if locked() && k.asked.Swap(true) {
		return "", ErrLocked
	}
	s, err := k.run("", "lookup")
	if err != nil || (s == "" && locked()) {
		return "", errors.Join(ErrLocked, err)
	}
	return s, nil
}

func (k *SecretTool) Set(secret string) error {
	if _, err := k.run(secret, "store", "--label="+k.Label); err != nil {
		return err
	}
	if got, err := k.run("", "lookup"); err != nil || got != secret {
		return errors.Join(errors.New("auth: the keyring did not keep the login"), err)
	}
	return nil
}

func (k *SecretTool) Delete() error { _, err := k.run("", "clear"); return err }
