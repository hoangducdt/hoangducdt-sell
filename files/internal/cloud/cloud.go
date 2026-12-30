package cloud

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"golang.org/x/sys/unix"
)

const (
	State  = "user.sell.state"
	Pinned = "user.sell.pinned"
	fuseFS = 0x65735546
)

var (
	ErrNotCloud = errors.New("notcloud")
	ErrKept     = errors.New("kept")
	links       = map[string]bool{"share": true, "shareEdit": true, "web": true}
)

func attr(path, name string) string {
	buf := make([]byte, 64)
	n, err := unix.Lgetxattr(path, name, buf)
	if err != nil || n <= 0 {
		return ""
	}
	return string(buf[:n])
}

func Read(path string) (string, bool) {
	s := attr(path, State)
	if s == "" {
		return "", false
	}
	return s, attr(path, Pinned) == "1"
}

func OnFuse(dir string) bool {
	var st unix.Statfs_t
	return unix.Statfs(dir, &st) == nil && st.Type == fuseFS
}

func busy(err error) error {
	if errors.Is(err, syscall.EBUSY) {
		return ErrKept
	}
	return err
}

func Apply(path, do string) error {
	name, value := Pinned, "1"
	switch do {
	case "pin":
	case "unpin":
		value = "0"
	case "free":
		name, value = State, "online"
	default:
		return fmt.Errorf("cloud: %q is not pin, unpin or free", do)
	}
	if attr(path, State) == "" {
		return ErrNotCloud
	}
	return busy(unix.Setxattr(path, name, []byte(value), 0))
}

func unescape(s string) string {
	return strings.NewReplacer(`\040`, " ", `\011`, "\t", `\012`, "\n", `\134`, `\`).Replace(s)
}

func Account(path, mounts string) string {
	for line := range strings.SplitSeq(mounts, "\n") {
		part := strings.Fields(line)
		if len(part) < 3 || part[2] != "fuse.gdrive" {
			continue
		}
		at := unescape(part[1])
		if path == at || strings.HasPrefix(path, at+"/") {
			return "gdrive"
		}
	}
	return "onedrive"
}

func SocketPath(runtime, path, mounts string) string {
	if !filepath.IsAbs(runtime) {
		return ""
	}
	return filepath.Join(runtime, "hoangducdt", Account(path, mounts)+".sock")
}

func ask(ctx context.Context, sock string, req map[string]string) (json.RawMessage, error) {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	c, err := (&net.Dialer{}).DialContext(ctx, "unix", sock)
	if err != nil {
		return nil, err
	}
	defer c.Close()
	if d, ok := ctx.Deadline(); ok {
		_ = c.SetDeadline(d)
	}
	line, _ := json.Marshal(req)
	if _, err := c.Write(append(line, '\n')); err != nil {
		return nil, err
	}
	answer, err := bufio.NewReader(c).ReadBytes('\n')
	if err != nil {
		return nil, err
	}
	var r struct {
		OK     bool            `json:"ok"`
		Error  string          `json:"error"`
		Result json.RawMessage `json:"result"`
	}
	if err := json.Unmarshal(answer, &r); err != nil {
		return nil, err
	}
	if !r.OK {
		return nil, errors.New(r.Error)
	}
	return r.Result, nil
}

func Status(ctx context.Context, sock string) (json.RawMessage, error) {
	return ask(ctx, sock, map[string]string{"cmd": "status"})
}

func Link(ctx context.Context, sock, cmd, path string) (string, error) {
	if !links[cmd] {
		return "", fmt.Errorf("cloud: %q gives no link", cmd)
	}
	raw, err := ask(ctx, sock, map[string]string{"cmd": cmd, "path": path})
	if err != nil {
		return "", err
	}
	var r struct {
		URL string `json:"url"`
	}
	if err := json.Unmarshal(raw, &r); err != nil {
		return "", err
	}
	if !strings.HasPrefix(r.URL, "https://") {
		return "", errors.New("cloud: no https link")
	}
	return r.URL, nil
}
