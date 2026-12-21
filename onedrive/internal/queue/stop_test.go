package queue

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"sell-onedrive/internal/remote"
	"sell-onedrive/internal/store"
)

type slowHash struct{ remote.Hasher }

func (h slowHash) Write(p []byte) (int, error) {
	time.Sleep(20 * time.Millisecond)
	return h.Hasher.Write(p)
}

type slowDrive struct{ remote.Drive }

func (d slowDrive) NewHash() remote.Hasher { return slowHash{d.Drive.NewHash()} }

// the hash of a big file before it is sent ends with the run: a stop of the service waited for it, past
// systemd's stop timeout, and was killed (audit 6.160.8.10 U1)
func TestSnapStopsWithTheRun(t *testing.T) {
	e := setup(t)
	it := &store.Item{DriveID: "0a1b2c3d4e5f6071", ID: "big", MTime: e.day}
	p := e.c.Path(it.DriveID, it.ID)
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, make([]byte, 8<<20), 0o600); err != nil { // (~5 s of a slow hash)
		t.Fatal(err)
	}
	r := *e.r
	r.G = slowDrive{e.r.G}
	c, cancel := context.WithCancel(context.Background())
	time.AfterFunc(100*time.Millisecond, cancel)
	start := time.Now()
	if _, err := r.snap(c, it); err == nil {
		t.Fatal("a hash cut short gave a snapshot")
	}
	if d := time.Since(start); d > time.Second {
		t.Fatalf("snap went on %v after the stop", d)
	}
}
