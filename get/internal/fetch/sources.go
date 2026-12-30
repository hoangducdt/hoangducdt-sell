package fetch

import (
	"context"
	"io"
	"net/http"
	"net/url"
	"os/exec"
	"path/filepath"
	"strings"
)

func FTP(link string) bool {
	u, err := url.Parse(link)
	return err == nil && len(link) <= 8192 && u.Scheme == "ftp" && u.Hostname() != "" && u.User == nil && u.Path != "" && !strings.HasSuffix(u.Path, "/")
}

func Endpoint(raw string, proxy bool) bool {
	if raw == "" {
		return true
	}
	u, err := url.Parse(raw)
	if err != nil || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || len(raw) > 2048 {
		return false
	}
	if proxy {
		return (u.Path == "" || u.Path == "/") && (u.Scheme == "http" || u.Scheme == "https" || u.Scheme == "socks5" || u.Scheme == "socks5h")
	}
	return u.Scheme == "https"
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

func ftpResponse(ctx context.Context, link, proxy string) (*http.Response, error) {
	ctx, stop := context.WithCancel(ctx)
	args := []string{"--disable", "--silent", "--fail", "--globoff", "--proto", "=ftp", "--ftp-skip-pasv-ip", "--connect-timeout", "30", "--speed-limit", "1", "--speed-time", "45"}
	if proxy != "" {
		args = append(args, "--proxy", proxy, "--noproxy", "")
	}
	cmd := exec.CommandContext(ctx, "curl", append(args, "--", link)...)
	reader, writer := io.Pipe()
	cmd.Stdout = writer
	if err := cmd.Start(); err != nil {
		stop()
		reader.Close()
		writer.Close()
		return nil, Fault(Status, "curl is required for FTP")
	}
	go func() { err := cmd.Wait(); writer.CloseWithError(err) }()
	u, _ := url.Parse(link)
	return &http.Response{StatusCode: 200, ContentLength: -1, Request: &http.Request{URL: u}, Body: &ftpBody{reader, stop}}, nil
}

type ftpBody struct {
	*io.PipeReader
	stop context.CancelFunc
}

func (b *ftpBody) Close() error { b.stop(); return b.PipeReader.Close() }
