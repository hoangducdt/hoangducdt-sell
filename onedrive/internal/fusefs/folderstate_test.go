package fusefs

import (
	"fmt"
	"path/filepath"
	"testing"
	"time"

	"sell-onedrive/internal/store"
)

func TestFolderStateIsConstantTime(t *testing.T) {
	e := setup(t)
	docs := e.byPath(t, filepath.Join(e.mnt, "Docs"))
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		for i := 0; i < 30000; i++ {
			if err := tx.Put(&store.Item{DriveID: docs.DriveID, ID: fmt.Sprintf("%s!f%d", docs.DriveID, i), ParentDrive: docs.DriveID,
				ParentID: docs.ID, Name: fmt.Sprintf("f%d", i), Size: 1, Scope: "me"}); err != nil {
				return err
			}
		}
		return nil
	})
	if st := e.f.folderStateCached(ctx, docs); st != "online" {
		t.Fatal(st)
	}
	time.Sleep(folderTTL + 100*time.Millisecond)
	start := time.Now()
	e.f.folderStateCached(ctx, docs)
	if took := time.Since(start); took > time.Millisecond {
		t.Fatalf("a folder's state asked again, nothing changed: %v", took)
	}
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		it, _ := tx.Get(docs.DriveID, docs.DriveID+"!f7")
		it.Conflict = true
		return tx.Put(it)
	})
	if st := e.f.folderStateCached(ctx, docs); st != "conflict" {
		t.Fatalf("after a change: %s", st)
	}
}
