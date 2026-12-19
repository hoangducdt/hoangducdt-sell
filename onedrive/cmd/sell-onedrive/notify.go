package main

import (
	"net"
	"strings"
)

// sdNotify tells systemd (Type=notify) a state such as "READY=1"; nothing when not started by it.
func sdNotify(getenv func(string) string, state string) error {
	sock := getenv("NOTIFY_SOCKET")
	if sock == "" {
		return nil
	}
	if strings.HasPrefix(sock, "@") { // an abstract socket
		sock = "\x00" + sock[1:]
	}
	c, err := net.DialUnix("unixgram", nil, &net.UnixAddr{Name: sock, Net: "unixgram"})
	if err != nil {
		return err
	}
	defer c.Close()
	_, err = c.Write([]byte(state))
	return err
}
