package fusefs

import (
	"os"
	"path/filepath"
	"testing"
)

func TestFileNodeHoldsNoChildPlace(t *testing.T) {
	e := setup(t)
	if _, err := os.Stat(filepath.Join(e.mnt, "Docs", "a.txt")); err != nil {
		t.Fatal(err)
	}
	e.f.mu.Lock()
	defer e.f.mu.Unlock()
	files, dirs := 0, 0
	for _, in := range e.f.nodes {
		n, ok := in.Operations().(*node)
		if !ok || n == e.f.root {
			continue
		}
		if in.IsDir() {
			dirs++
			continue
		}
		files++
		if n.cdrive != "" || n.cid != "" {
			t.Fatalf("a file's node keeps %q %q", n.cdrive, n.cid)
		}
	}
	if files == 0 || dirs == 0 {
		t.Fatalf("%d files, %d folders looked at", files, dirs)
	}
}
