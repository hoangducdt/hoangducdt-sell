package content

import (
	"testing"
	"time"

	"sell-onedrive/internal/remote"
)

// slowHash: a hash of a big file on a slow disk — each piece takes a while
type slowHash struct{ remote.Hasher }

func (h slowHash) Write(p []byte) (int, error) {
	time.Sleep(20 * time.Millisecond)
	return h.Hasher.Write(p)
}

type slowDrive struct{ remote.Drive }

func (d slowDrive) NewHash() remote.Hasher { return slowHash{d.Drive.NewHash()} }

// the check of a whole download stops with the cache: a stop of the service waited for the hash of a
// big file to end, past systemd's stop timeout, and was killed (audit 6.160.8.10 U1)
func TestCloseStopsAHashUnderWay(t *testing.T) {
	const size = 8 << 20 // (256 pieces of io.Copy's 32 KiB: ~5 s at 20 ms each)
	e := setup(t, Options{ReadAhead: -1, BlockSize: 1 << 20}, size)
	e.read(t, 0, size)
	e.c.Wait()
	it := *e.item(t)
	c2, err := New(e.c.dir, e.st, slowDrive{e.g}, Options{BlockSize: 1 << 20, ReadAhead: -1})
	if err != nil {
		t.Fatal(err)
	}
	c2.spawn(func() { _ = c2.verify(&it) })
	time.Sleep(100 * time.Millisecond) // (under way)
	start := time.Now()
	c2.Close()
	if d := time.Since(start); d > time.Second {
		t.Fatalf("Close waited %v for a hash", d)
	}
}
