package store

import (
	"context"
	"fmt"
	"path/filepath"
	"testing"
	"time"
)

func TestFolderState(t *testing.T) {
	ctx := context.Background()
	s, err := Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	put := func(it Item) {
		if err := s.Update(ctx, func(tx *Tx) error { return tx.Put(&it) }); err != nil {
			t.Fatal(err)
		}
	}
	state := func(d, id string) FolderSum {
		var f FolderSum
		if err := s.View(ctx, func(tx *Tx) error { var err error; f, err = tx.FolderState(d, id); return err }); err != nil {
			t.Fatal(err)
		}
		return f
	}
	put(Item{DriveID: "d", ID: "a", Name: "A", Dir: true, Scope: "me"})
	put(Item{DriveID: "d", ID: "a1", ParentDrive: "d", ParentID: "a", Name: "x", Scope: "me", Content: Available})
	put(Item{DriveID: "d", ID: "sub", ParentDrive: "d", ParentID: "a", Name: "Sub", Dir: true, Scope: "me"})
	put(Item{DriveID: "d", ID: "s1", ParentDrive: "d", ParentID: "sub", Name: "y", Scope: "me", Content: Available})
	put(Item{DriveID: "d", ID: "gone", ParentDrive: "d", ParentID: "sub", Name: "z", Scope: "me", LocalDeleted: true})
	if f := state("d", "a"); f != (FolderSum{Files: true}) {
		t.Fatalf("all here: %+v", f)
	}
	put(Item{DriveID: "d", ID: "lnk", ParentDrive: "d", ParentID: "sub", Name: "Team", Dir: true, Scope: "me", RemoteDrive: "e", RemoteID: "e!1"})
	put(Item{DriveID: "e", ID: "e!1", Name: "Team", Dir: true, Scope: "shared:e!1"})
	put(Item{DriveID: "e", ID: "e!2", ParentDrive: "e", ParentID: "e!1", Name: "plan", Scope: "shared:e!1"})
	if f := state("d", "a"); f != (FolderSum{Files: true, NotHere: true}) {
		t.Fatalf("one only in the cloud, in a shared folder: %+v", f)
	}
	put(Item{DriveID: "d", ID: "s2", ParentDrive: "d", ParentID: "sub", Name: "w", Scope: "me", Content: Available, Dirty: true})
	put(Item{DriveID: "d", ID: "s3", ParentDrive: "d", ParentID: "sub", Name: "v", Scope: "me", Content: Available, Conflict: true})
	if f := state("d", "a"); f != (FolderSum{Files: true, NotHere: true, Changing: true, Conflicts: true}) {
		t.Fatalf("%+v", f)
	}
	if f := state("e", "e!1"); f != (FolderSum{Files: true, NotHere: true}) {
		t.Fatalf("the shared folder itself: %+v", f)
	}
	put(Item{DriveID: "d", ID: "other", Name: "Other", Dir: true, Scope: "me"})
	if f := state("d", "other"); f != (FolderSum{}) {
		t.Fatalf("an empty folder next to a changing one: %+v", f)
	}
	put(Item{DriveID: "e", ID: "e!3", ParentDrive: "e", ParentID: "e!1", Name: "new", Scope: "shared:e!1", Orphan: true})
	put(Item{DriveID: "d", ID: "lnk2", ParentDrive: "d", ParentID: "other", Name: "Team", Dir: true, Scope: "me", RemoteDrive: "e", RemoteID: "e!1"})
	if f := state("d", "other"); f != (FolderSum{Files: true, NotHere: true, Changing: true}) {
		t.Fatalf("a change inside a shared folder: %+v", f)
	}
}

func TestAHugeFolderAnswersAtOnce(t *testing.T) {
	ctx := context.Background()
	s, err := Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	err = s.Update(ctx, func(tx *Tx) error {
		if err := tx.Put(&Item{DriveID: "d", ID: "a", Name: "A", Dir: true, Scope: "me"}); err != nil {
			return err
		}
		for i := range 40000 {
			if err := tx.Put(&Item{DriveID: "d", ID: fmt.Sprint("f", i), ParentDrive: "d", ParentID: "a", Name: fmt.Sprint(i), Scope: "me"}); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	best := time.Hour
	for range 5 {
		start := time.Now()
		if err := s.View(ctx, func(tx *Tx) error { _, err := tx.FolderState("d", "a"); return err }); err != nil {
			t.Fatal(err)
		}
		best = min(best, time.Since(start))
	}
	if best > 20*time.Millisecond {
		t.Fatalf("40000 files, none here: %v", best)
	}
}
