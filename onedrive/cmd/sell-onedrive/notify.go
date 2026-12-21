package main

import (
	"net"
	"strings"
	"time"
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

// extendingWhile runs f, telling systemd every so often meanwhile that the start takes longer (each time a
// minute more): a step that can wait long — a move of the contents, the keyring's unlock box.
func extendingWhile(getenv func(string) string, every time.Duration, f func()) {
	stop, gone := make(chan struct{}), make(chan struct{})
	go func() {
		defer close(gone)
		t := time.NewTicker(every)
		defer t.Stop()
		for {
			_ = sdNotify(getenv, "EXTEND_TIMEOUT_USEC=60000000")
			select {
			case <-stop:
				return
			case <-t.C:
			}
		}
	}()
	f()
	close(stop)
	<-gone
}
