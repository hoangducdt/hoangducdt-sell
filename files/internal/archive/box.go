package archive

import (
	"bytes"
	"context"
	"errors"
	"io"
	"os"
	"os/exec"
	"strings"
	"sync"
	"syscall"
	"time"

	"golang.org/x/sys/unix"

	"sell-files/internal/ops"
)

type Error string

func (e Error) Error() string { return string(e) }

const (
	ErrPassword = Error("password")
	ErrLocked   = Error("locked")
	ErrBroken   = Error("broken")
	ErrEmpty    = Error("empty")
	ErrOutside  = Error("outside")
	ErrTool     = Error("tool")
	ErrFormat   = Error("format")
)

func Code(err error) string {
	var e Error
	if errors.As(err, &e) {
		return string(e)
	}
	return ops.Code(err)
}

func boxed(ctx context.Context, binds []string, argv ...string) (*exec.Cmd, error) {
	box, err := exec.LookPath("bwrap")
	if err != nil {
		return nil, ErrTool
	}
	if _, err := os.Stat("/usr/bin/" + argv[0]); err != nil {
		return nil, ErrTool
	}
	args := []string{"--unshare-all", "--die-with-parent", "--new-session", "--cap-drop", "ALL",
		"--ro-bind", "/usr", "/usr", "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib", "/lib64", "--symlink", "usr/bin", "/bin",
		"--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp"}
	args = append(args, binds...)
	args = append(args, "--clearenv", "--setenv", "PATH", "/usr/bin", "--setenv", "LC_ALL", "C.UTF-8", "--setenv", "TMPDIR", "/tmp", "--chdir", "/tmp", "--")
	c := exec.CommandContext(ctx, box, append(args, argv...)...)
	c.Env = []string{"PATH=/usr/bin"}
	c.WaitDelay = 5 * time.Second
	c.SysProcAttr = &syscall.SysProcAttr{Pdeathsig: syscall.SIGKILL}
	return c, nil
}

const prompt = "Enter passphrase:"

type notes struct {
	mu   sync.Mutex
	text bytes.Buffer
	most int
	stop func()
	bad  bool
}

func (n *notes) Write(p []byte) (int, error) {
	n.mu.Lock()
	defer n.mu.Unlock()
	if n.text.Len() < 64<<10 {
		n.text.Write(p)
	}
	if !n.bad && bytes.Count(n.text.Bytes(), []byte(prompt)) > n.most {
		n.bad = true
		n.stop()
	}
	return len(p), nil
}

func (n *notes) verdict(failed bool) error {
	n.mu.Lock()
	defer n.mu.Unlock()
	s := n.text.String()
	switch {
	case n.bad, strings.Contains(s, "Incorrect passphrase"):
		return ErrPassword
	case strings.Contains(s, "encrypted"):
		return ErrLocked
	case strings.Contains(s, "No space left"):
		return unix.ENOSPC
	case failed:
		return ErrBroken
	}
	return nil
}

func typeable(password string) bool { return !strings.ContainsAny(password, "\n\r\x00") }

func secret(password string) io.Reader {
	if password == "" {
		return nil
	}
	return strings.NewReader(password + "\n")
}

func space(dir string, reserve int64) error {
	var fs unix.Statfs_t
	if err := unix.Statfs(dir, &fs); err != nil {
		return nil
	}
	if int64(fs.Bavail)*fs.Bsize < reserve {
		return unix.ENOSPC
	}
	return nil
}
