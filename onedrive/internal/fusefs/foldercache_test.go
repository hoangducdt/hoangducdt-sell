package fusefs

import (
	"fmt"
	"path/filepath"
	"testing"
	"time"
)

// audit 6.159.10 P5-7: folderCache kept a state for every folder ever asked, for the daemon's life — an
// entry read before the database last changed and older than folderTTL is never served again: dropped.
func TestFolderCacheShrinks(t *testing.T) {
	e := setup(t)
	docs := e.byPath(t, filepath.Join(e.mnt, "Docs"))
	stale := folderCached{"online", time.Now().Add(-time.Hour), e.st.Writes() - 1}
	for i := 0; i < 100000; i++ {
		e.f.folderCache.Store(fmt.Sprintf("d\x00old%d", i), stale)
	}
	e.f.folderStateCached(ctx, docs)
	n := 0
	e.f.folderCache.Range(func(_, _ any) bool { n++; return true })
	if n != 1 {
		t.Fatalf("%d entries kept", n)
	}
}
