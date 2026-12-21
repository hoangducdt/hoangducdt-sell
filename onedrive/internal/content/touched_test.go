package content

import (
	"fmt"
	"testing"
	"time"

	"sell-onedrive/internal/store"
)

func TestTouchedShrinks(t *testing.T) {
	e := setup(t, Options{}, 10)
	old := time.Now().Add(-time.Hour)
	e.c.mu.Lock()
	for i := 0; i < 100000; i++ {
		e.c.touched[[2]string{"d", fmt.Sprintf("old%d", i)}] = old
	}
	e.c.mu.Unlock()
	e.c.touch(&store.Item{DriveID: "d", ID: "fresh"})
	e.c.mu.Lock()
	n := len(e.c.touched)
	e.c.mu.Unlock()
	if n != 1 {
		t.Fatalf("%d entries kept", n)
	}
}
