package main

import (
	"net"
	"path/filepath"
	"testing"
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
