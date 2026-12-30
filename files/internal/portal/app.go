package portal

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"
)

type App struct {
	Script string
}

func (p App) Pick(ctx context.Context, a Ask) (Answer, bool, error) {
	dir, err := os.MkdirTemp("", "sell-pick-")
	if err != nil {
		return Answer{}, false, err
	}
	defer os.RemoveAll(dir)
	out := filepath.Join(dir, "answer.json")
	req, err := json.Marshal(a)
	if err != nil {
		return Answer{}, false, err
	}
	cmd := exec.CommandContext(ctx, p.Script, "files")
	cmd.Env = append(os.Environ(), "SELL_PICK="+string(req), "SELL_PICK_OUT="+out)
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	cmd.Cancel = func() error { return syscall.Kill(-cmd.Process.Pid, syscall.SIGTERM) }
	cmd.WaitDelay = 5 * time.Second
	runErr := cmd.Run()
	if ctx.Err() != nil {
		return Answer{}, false, nil
	}
	b, readErr := os.ReadFile(out)
	if readErr == nil {
		var ans Answer
		if err := json.Unmarshal(b, &ans); err != nil {
			return Answer{}, false, err
		}
		return ans, true, nil
	}
	if runErr != nil {
		return Answer{}, false, runErr
	}
	if !errors.Is(readErr, os.ErrNotExist) {
		return Answer{}, false, readErr
	}
	return Answer{}, false, nil
}
