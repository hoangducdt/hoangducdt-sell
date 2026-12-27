package main

import (
	"log"
	"net"
	"os"
	"os/signal"
	"syscall"

	"sell-login/internal/bus"
)

func ready() {
	if s := os.Getenv("NOTIFY_SOCKET"); s != "" {
		if c, err := net.Dial("unixgram", s); err == nil {
			_, _ = c.Write([]byte("READY=1"))
			c.Close()
		}
	}
}

func main() {
	log.SetFlags(0)
	s := newServer("/run/sell-login", "/var/lib/sell-login")
	conn, err := bus.Dial(bus.SystemSocket, s.call, s.signal)
	if err != nil {
		log.Fatal(err)
	}
	s.bus = conn
	if err := s.open(); err != nil {
		log.Fatal(err)
	}
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGTERM, syscall.SIGINT)
	ready()
	select {
	case <-stop:
	case <-conn.Done:
		log.Fatal("the system bus went away")
	}
}
