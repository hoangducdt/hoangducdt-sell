package fetch

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"unicode"
)

func FTP(link string) bool {
	u, err := url.Parse(link)
	return err == nil && len(link) <= 8192 && (u.Scheme == "ftp" || u.Scheme == "ftps") && u.Hostname() != "" && u.RawQuery == "" && u.Fragment == "" &&
		u.Path != "" && !strings.HasSuffix(u.Path, "/") && plain(u.Path) && plainUser(u.User)
}

func plain(text string) bool {
	return !strings.ContainsFunc(text, unicode.IsControl)
}

func plainUser(user *url.Userinfo) bool {
	secret, _ := user.Password()
	return user == nil || plain(user.Username()) && plain(secret) && !strings.Contains(user.Username(), ":")
}

func Shown(link string) string {
	if u, err := url.Parse(link); err == nil && u.User != nil {
		return u.Redacted()
	}
	return link
}

func Endpoint(raw string, proxy bool) bool {
	if raw == "" {
		return true
	}
	u, err := url.Parse(raw)
	if err != nil || u.Hostname() == "" || !plainUser(u.User) || u.RawQuery != "" || u.Fragment != "" || len(raw) > 2048 {
		return false
	}
	if proxy {
		return (u.Path == "" || u.Path == "/") && (u.Scheme == "http" || u.Scheme == "https" || u.Scheme == "socks5" || u.Scheme == "socks5h")
	}
	return u.Scheme == "https" && u.User == nil
}

func Mirror(link, github, hugging string) string {
	u, err := url.Parse(link)
	if err != nil || u.Scheme != "https" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return ""
	}
	switch strings.ToLower(u.Host) {
	case "github.com":
		if github != "" {
			return strings.TrimRight(github, "/") + "/" + link
		}
	case "huggingface.co":
		if hugging != "" {
			return strings.TrimRight(hugging, "/") + u.EscapedPath()
		}
	}
	return ""
}

func Category(name string) string {
	switch strings.ToLower(filepath.Ext(name)) {
	case ".pdf", ".doc", ".docx", ".odt", ".txt", ".epub":
		return "Documents"
	case ".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".avif":
		return "Pictures"
	case ".mp3", ".flac", ".wav", ".ogg", ".m4a":
		return "Music"
	case ".mp4", ".mkv", ".webm", ".mov", ".avi":
		return "Videos"
	case ".zip", ".gz", ".xz", ".bz2", ".7z", ".rar", ".tar", ".zst":
		return "Archives"
	}
	return "Other"
}

const (
	curlNoDir     = 9
	curlNoFile    = 19
	curlNoRange   = 33
	curlNoResume  = 36
	curlBadCert   = 60
	curlNoLogin   = 67
	curlNotFound  = 78
	curlNoTLS     = 64
	curlRefusedIt = 25
)

func quoted(text string) string {
	return `"` + strings.NewReplacer(`\`, `\\`, `"`, `\"`).Replace(text) + `"`
}

func curlOrders(link, proxy string) string {
	u, _ := url.Parse(link)
	user := u.User
	u.User = nil
	orders := "url = " + quoted(u.String()) + "\n"
	if user != nil {
		secret, _ := user.Password()
		orders += "user = " + quoted(user.Username()+":"+secret) + "\n"
	}
	if proxy != "" {
		orders += "proxy = " + quoted(proxy) + "\nnoproxy = \"\"\n"
	}
	return orders
}

func curl(ctx context.Context, link, proxy string, more ...string) *exec.Cmd {
	args := []string{"--disable", "--silent", "--fail", "--globoff", "--proto", "=ftp,ftps", "--ftp-skip-pasv-ip", "--connect-timeout", "30", "--speed-limit", "1", "--speed-time", "45"}
	c := exec.CommandContext(ctx, "curl", append(append(args, more...), "--config", "-")...)
	c.Stdin = strings.NewReader(curlOrders(link, proxy))
	return c
}

func curlTrouble(err error) error {
	var quit *exec.ExitError
	if errors.Is(err, exec.ErrNotFound) {
		return Fault(Status, "curl is required for FTP")
	}
	if !errors.As(err, &quit) {
		return Passing(err.Error())
	}
	detail := "FTP, curl " + strconv.Itoa(quit.ExitCode())
	switch quit.ExitCode() {
	case curlNoLogin, curlRefusedIt:
		return Fault(Denied, detail)
	case curlNoDir, curlNoFile, curlNotFound:
		return Fault(Gone, detail)
	case curlNoRange, curlNoResume:
		return Fault(Changed, detail)
	case curlBadCert, curlNoTLS:
		return Fault(Unsafe, detail)
	}
	return Passing(detail)
}

func ftpFacts(ctx context.Context, link, proxy string) (size int64, modified string, err error) {
	raw, err := curl(ctx, link, proxy, "--head", "--max-time", "60").Output()
	if err != nil {
		return -1, "", curlTrouble(err)
	}
	size = -1
	for line := range strings.Lines(string(raw)) {
		name, value, _ := strings.Cut(strings.TrimSpace(line), ":")
		value = strings.TrimSpace(value)
		switch strings.ToLower(name) {
		case "content-length":
			if n, err := strconv.ParseInt(value, 10, 64); err == nil && n >= 0 {
				size = n
			}
		case "last-modified":
			modified = value
		}
	}
	return size, modified, nil
}

func ftpResponse(ctx context.Context, link, proxy string, from, to int64) (*http.Response, error) {
	size, modified, err := ftpFacts(ctx, link, proxy)
	if err != nil {
		return nil, err
	}
	u, _ := url.Parse(link)
	u.User = nil
	res := &http.Response{StatusCode: http.StatusOK, Status: "200 OK", ContentLength: size, Header: http.Header{}, Request: &http.Request{URL: u}, Body: http.NoBody}
	if modified != "" {
		res.Header.Set("Last-Modified", modified)
	}
	if size == 0 {
		return res, nil
	}
	var more []string
	if from >= 0 && size > 0 {
		if from >= size {
			res.StatusCode, res.Status = http.StatusRequestedRangeNotSatisfiable, "416 past the end"
			return res, nil
		}
		last := size - 1
		if to > 0 {
			last = min(last, to-1)
		}
		res.StatusCode, res.Status, res.ContentLength = http.StatusPartialContent, "206 part", last-from+1
		res.Header.Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", from, last, size))
		if from > 0 || last < size-1 {
			more = []string{"--range", fmt.Sprintf("%d-%d", from, last)}
		}
	}
	ctx, stop := context.WithCancel(ctx)
	cmd := curl(ctx, link, proxy, more...)
	reader, writer := io.Pipe()
	cmd.Stdout = writer
	if err := cmd.Start(); err != nil {
		stop()
		return nil, curlTrouble(err)
	}
	go func() {
		err := cmd.Wait()
		if err != nil {
			err = curlTrouble(err)
		}
		writer.CloseWithError(err)
	}()
	res.Body = &ftpBody{reader, stop}
	return res, nil
}

type ftpBody struct {
	*io.PipeReader
	stop context.CancelFunc
}

func (b *ftpBody) Close() error { b.stop(); return b.PipeReader.Close() }
