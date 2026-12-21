package fusefs

import (
	"fmt"
	"path/filepath"
	"testing"
	"time"
)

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
