package fusefs

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"

	"sell-onedrive/internal/store"
)

// audit 6.159.10 P5-5: freeing a folder committed once a file (~5.6 ms each): 78 000 files took ~7 minutes
// inside one setxattr, holding the write lock between. Freed in batches now.
func TestFreeBatchesCommits(t *testing.T) {
	e := setup(t)
	docs := e.byPath(t, filepath.Join(e.mnt, "Docs"))
	const n = 5000
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		for i := 0; i < n; i++ {
			if err := tx.Put(&store.Item{DriveID: docs.DriveID, ID: fmt.Sprintf("%s!f%d", docs.DriveID, i), ParentDrive: docs.DriveID,
				ParentID: docs.ID, Name: fmt.Sprintf("f%d", i), Size: 1, Scope: "me", Content: store.Available}); err != nil {
				return err
			}
		}
		return nil
	})
	before := e.st.Writes()
	if err := os.WriteFile(filepath.Join(t.TempDir(), "x"), nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if errno := e.f.free(ctx, docs.Inode); errno != 0 {
		t.Fatal(errno)
	}
	if c := e.st.Writes() - before; c > 50 {
		t.Fatalf("%d commits to free %d files", c, n)
	}
	var left int
	_ = e.st.View(ctx, func(tx *store.Tx) error {
		fl, err := tx.SubtreeFiles(docs.DriveID, docs.ID)
		for _, f := range fl {
			if f.Content != store.Online {
				left++
			}
		}
		return err
	})
	if left != 0 {
		t.Fatalf("%d not freed", left)
	}
}
