package main

import (
	"net"
	"path/filepath"
	"testing"
	"time"
)

func TestSdNotify(t *testing.T) {
	sock := filepath.Join(t.TempDir(), "notify")
	l, err := net.ListenUnixgram("unixgram", &net.UnixAddr{Name: sock, Net: "unixgram"})
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	if err := sdNotify(func(k string) string { return map[string]string{"NOTIFY_SOCKET": sock}[k] }, "READY=1"); err != nil {
		t.Fatal(err)
	}
	b := make([]byte, 64)
	n, _, err := l.ReadFrom(b)
	if err != nil || string(b[:n]) != "READY=1" {
		t.Fatalf("%q %v", b[:n], err)
	}
	if err := sdNotify(func(string) string { return "" }, "READY=1"); err != nil {
		t.Fatal("not under systemd: nothing to do", err)
	}
}

func TestSlowStartStepExtendsTheTimeout(t *testing.T) {
	sock := filepath.Join(t.TempDir(), "notify")
	l, err := net.ListenUnixgram("unixgram", &net.UnixAddr{Name: sock, Net: "unixgram"})
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	getenv := func(k string) string { return map[string]string{"NOTIFY_SOCKET": sock}[k] }
	extendingWhile(getenv, 10*time.Millisecond, func() { time.Sleep(55 * time.Millisecond) })
	_ = l.SetReadDeadline(time.Now().Add(time.Second))
	n := 0
	for b := make([]byte, 64); ; n++ {
		k, _, err := l.ReadFrom(b)
		if err != nil {
			break
		}
		if string(b[:k]) != "EXTEND_TIMEOUT_USEC=60000000" {
			t.Fatalf("%q", b[:k])
		}
		_ = l.SetReadDeadline(time.Now().Add(50 * time.Millisecond))
	}
	if n < 3 {
		t.Fatalf("extended %d times while it waited", n)
	}
}
