package portal

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"syscall"
	"time"
)

type App struct {
	Script string
}

func (p App) Pick(ctx context.Context, a Ask) (Answer, bool, error) {
	var ans Answer
	ok, err := p.ask(ctx, "files", "SELL_PICK", a, &ans)
	return ans, ok, err
}

func (p App) Share(ctx context.Context, a ShareAsk) (ShareAnswer, bool, error) {
	var ans ShareAnswer
	ok, err := p.ask(ctx, "share", "SELL_SHARE", a, &ans)
	return ans, ok, err
}

func (p App) Monitors(ctx context.Context) ([]Source, error) {
	b, err := exec.CommandContext(ctx, "niri", "msg", "--json", "outputs").Output()
	if err != nil {
		return nil, err
	}
	return monitors(b)
}

func monitors(b []byte) ([]Source, error) {
	var all map[string]struct {
		Make, Model string
		Logical     *struct{ Width, Height int }
	}
	if err := json.Unmarshal(b, &all); err != nil {
		return nil, err
	}
	var out []Source
	for name, o := range all {
		if o.Logical != nil {
			out = append(out, Source{Key: "m" + name, Kind: kindMonitor, App: name, Title: strings.TrimSpace(o.Make + " " + o.Model)})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Key < out[j].Key })
	return out, nil
}

func (p App) ask(ctx context.Context, app, name string, a, ans any) (bool, error) {
	dir, err := os.MkdirTemp("", "sell-pick-")
	if err != nil {
		return false, err
	}
	defer os.RemoveAll(dir)
	out := filepath.Join(dir, "answer.json")
	req, err := json.Marshal(a)
	if err != nil {
		return false, err
	}
	cmd := exec.CommandContext(ctx, p.Script, app)
	cmd.Env = append(os.Environ(), name+"="+string(req), name+"_OUT="+out)
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true, Pdeathsig: syscall.SIGTERM}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	cmd.Cancel = func() error { return syscall.Kill(-cmd.Process.Pid, syscall.SIGTERM) }
	cmd.WaitDelay = 5 * time.Second
	runErr := cmd.Run()
	if ctx.Err() != nil {
		return false, nil
	}
	b, readErr := os.ReadFile(out)
	if readErr == nil {
		err := json.Unmarshal(b, ans)
		return err == nil, err
	}
	if runErr != nil {
		return false, runErr
	}
	if !errors.Is(readErr, os.ErrNotExist) {
		return false, readErr
	}
	return false, nil
}
