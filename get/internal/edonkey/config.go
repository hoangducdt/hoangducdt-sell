package edonkey

import (
	"fmt"
	"net/url"
	"path/filepath"
	"strings"
)

const (
	leastUp     = 10
	proxySocks5 = 0
	proxyHTTP   = 2
)

type Settings struct {
	Down   int64
	Up     int64
	NoUPnP bool
	Proxy  string
}

func kilobytes(limit, least int64) int64 {
	if limit <= 0 {
		return 0
	}
	return max(least, limit/1024)
}

func flag(on bool) int {
	if on {
		return 1
	}
	return 0
}

func proxyFits(raw string) bool {
	if raw == "" {
		return true
	}
	u, err := url.Parse(raw)
	return err == nil && u.Hostname() != "" && (u.Scheme == "http" || strings.HasPrefix(u.Scheme, "socks5"))
}

func proxyLines(raw string) (lines string, hasUDP bool) {
	u, err := url.Parse(raw)
	if raw == "" || err != nil {
		return "ProxyEnableProxy=0\n", true
	}
	kind, port := proxyHTTP, u.Port()
	if strings.HasPrefix(u.Scheme, "socks5") {
		kind = proxySocks5
	}
	if port == "" {
		port = map[int]string{proxyHTTP: "80", proxySocks5: "1080"}[kind]
	}
	password, hasPassword := u.User.Password()
	return fmt.Sprintf("ProxyEnableProxy=1\nProxyType=%d\nProxyName=%s\nProxyPort=%s\nProxyEnablePassword=%d\nProxyUser=%s\nProxyPassword=%s\n",
		kind, u.Hostname(), port, flag(hasPassword), u.User.Username(), password), kind == proxySocks5
}

func daemonConfig(dir string, s Settings, ports [3]int, secret string, more []string) string {
	proxy, hasUDP := proxyLines(s.Proxy)
	head := fmt.Sprintf(`[eMule]
Nick=Sell
Port=%d
UDPPort=%d
UDPEnable=%d
TempDir=%s
IncomingDir=%s
ConnectToED2K=1
ConnectToKad=%d
Autoconnect=1
Reconnect=1
Serverlist=0
AddServerListFromServer=0
AddServerListFromClient=0
UPnPEnabled=%d
MaxDownload=%d
MaxUpload=%d
NewVersionCheck=0
%s
`, ports[0], ports[1], flag(hasUDP), filepath.Join(dir, "Temp"), filepath.Join(dir, "Incoming"), flag(hasUDP), flag(!s.NoUPnP), kilobytes(s.Down, 1), kilobytes(s.Up, leastUp), strings.Join(more, "\n"))
	return head + "[Proxy]\n" + proxy + fmt.Sprintf(`[ExternalConnect]
AcceptExternalConnections=1
ECAddress=127.0.0.1
ECPort=%d
ECPassword=%s
UPnPECEnabled=0
[WebServer]
Enabled=0
`, ports[2], secret)
}

func remoteConfig(port int, secret string) string {
	return fmt.Sprintf("Locale=\n[EC]\nHost=127.0.0.1\nPort=%d\nPassword=%s\nZLIB=0\nEncryption=1\n", port, strings.ToUpper(secret))
}
