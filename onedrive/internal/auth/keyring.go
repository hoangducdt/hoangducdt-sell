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

// SecretTool is the Secret Service through secret-tool (libsecret).
type SecretTool struct {
	Account, Label string

	asked atomic.Bool // the user was asked once to unlock it
}

func (k *SecretTool) run(stdin string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute) // (the user may be typing a password)
	defer cancel()
	cmd := exec.CommandContext(ctx, "secret-tool", append(args, "service", "hoangducdt-sell", "account", k.Account)...)
	cmd.Stdin = strings.NewReader(stdin)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	out, err := cmd.Output()
	if err != nil {
		// nothing found: 1 and nothing said
		if ee := (*exec.ExitError)(nil); errors.As(err, &ee) && ee.ExitCode() == 1 && stderr.Len() == 0 {
			return "", nil
		}
		return "", fmt.Errorf("auth: secret-tool: %w %s", err, strings.TrimSpace(stderr.String()))
	}
	return string(out), nil
}

// locked asks the default collection; no answer: not known (false).
func locked() bool {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "busctl", "--user", "get-property", "org.freedesktop.secrets",
		"/org/freedesktop/secrets/aliases/default", "org.freedesktop.Secret.Collection", "Locked").Output()
	return err == nil && strings.TrimSpace(string(out)) == "b true"
}

// Get asks the user at most once to unlock the keyring (looking a secret up does): after that it waits
// until something else has unlocked it.
func (k *SecretTool) Get() (string, error) {
	if _, err := exec.LookPath("secret-tool"); err != nil { // (libsecret gone: the keyring not usable now — the login kept, audit 6.160.8 R3-M2)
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
	if got, err := k.run("", "lookup"); err != nil || got != secret { // (a store that fails can still end with 0)
		return errors.Join(errors.New("auth: the keyring did not keep the login"), err)
	}
	return nil
}

func (k *SecretTool) Delete() error { _, err := k.run("", "clear"); return err }
