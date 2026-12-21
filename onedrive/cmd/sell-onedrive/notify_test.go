package main

import (
	"net"
	"path/filepath"
	"testing"
	"time"
)

// The user service is Type=notify: systemd counts it started only once the drive is mounted, so nothing
// started after it (or right after a restart) writes into the bare folder underneath, hidden once mounted.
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

// audit 6.160.8 R3-H5: loading the sign-in waits for the keyring (its unlock box: up to 2 minutes) longer than
// the 60 s systemd gives a start — killed, asked again at each restart. The start is extended while it waits.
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
