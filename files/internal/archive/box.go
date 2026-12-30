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

const spareNodes = 10000

const prompt = "Enter passphrase:"

type notes struct {
	mu    sync.Mutex
	tail  []byte
	asked int
	seen  map[error]bool
	most  int
	stop  func()
	bad   bool
}

var signs = map[string]error{
	"Incorrect passphrase":               ErrPassword,
	"Too many incorrect passphrases":     ErrPassword,
	"Wrong password":                     ErrPassword,
	"No space left":                      unix.ENOSPC,
	"is encrypted, but currently":        ErrLocked,
	"ncryption is not supported":         ErrLocked,
	"encryption not supported":           ErrLocked,
	"RAR encryption support unavailable": ErrLocked,
	"Reading encrypted data is not":      ErrLocked,
	"Decryption is unsupported due to":   ErrLocked,
}

func (n *notes) Write(p []byte) (int, error) {
	n.mu.Lock()
	defer n.mu.Unlock()
	n.tail = append(n.tail, p...)
	if n.seen == nil {
		n.seen = map[error]bool{}
	}
	for s, means := range signs {
		n.seen[means] = n.seen[means] || bytes.Contains(n.tail, []byte(s))
	}
	if i := bytes.LastIndex(n.tail, []byte(prompt)); i >= 0 {
		n.asked += bytes.Count(n.tail, []byte(prompt))
		n.tail = n.tail[i+len(prompt):]
	}
	if len(n.tail) > 64 {
		n.tail = append([]byte(nil), n.tail[len(n.tail)-64:]...)
	}
	if !n.bad && n.asked > n.most {
		n.bad = true
		n.stop()
	}
	return len(p), nil
}

func (n *notes) verdict(failed bool) error {
	n.mu.Lock()
	defer n.mu.Unlock()
	switch {
	case n.bad, n.seen[ErrPassword]:
		return ErrPassword
	case n.seen[unix.ENOSPC]:
		return unix.ENOSPC
	case n.seen[ErrLocked]:
		return ErrLocked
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

func space(at *os.File, reserve int64) error {
	_, err := room(at, reserve)
	return err
}

func room(at *os.File, reserve int64) (int64, error) {
	var fs unix.Statfs_t
	if err := unix.Fstatfs(int(at.Fd()), &fs); err != nil {
		return 0, err
	}
	free := int64(fs.Bavail) * fs.Bsize
	if free < reserve || fs.Files > 0 && fs.Ffree < spareNodes {
		return free, unix.ENOSPC
	}
	return free, nil
}
