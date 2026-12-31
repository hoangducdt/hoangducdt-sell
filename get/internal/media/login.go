package media

import (
	"context"
	"errors"
	"os/exec"
	"slices"
	"strings"
	"time"

	"sell-get/internal/fetch"
)

const readCookies = `import sys
if sys.argv[2]:
    sys.path.insert(0, sys.argv[2])
from yt_dlp.cookies import extract_cookies_from_browser
print(extract_cookies_from_browser(sys.argv[1]).get_cookie_header(sys.stdin.read()) or "")`

var (
	ErrEngine = errors.New("engine")
	ErrLogin  = errors.New("login")
)

func LoginCookie(ctx context.Context, browser, link string) (string, error) {
	if browser == "" || !slices.Contains(fetch.Logins, browser) || !fetch.ValidLink(link) {
		return "", ErrLogin
	}
	engine, err := exec.LookPath(Engine)
	if err != nil {
		return "", ErrEngine
	}
	ctx, stop := context.WithTimeout(ctx, time.Minute)
	defer stop()
	c := exec.CommandContext(ctx, "python3", "-I", "-c", readCookies, browser, engine)
	c.Stdin = strings.NewReader(link)
	c.WaitDelay = time.Second
	out, err := c.Output()
	cookie := strings.TrimSpace(string(out))
	if err != nil || cookie == "" || !(fetch.Visit{Cookie: cookie}).Valid() {
		return "", ErrLogin
	}
	return cookie, nil
}
