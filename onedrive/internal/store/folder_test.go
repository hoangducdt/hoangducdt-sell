package store

import (
	"context"
	"path/filepath"
	"testing"
)

// A folder's emblem, as OneDrive's own: what everything inside it (shared folders through their link
// included, deleted ones left out) adds up to.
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
	if f := state("d", "a"); f != (FolderSum{Files: 2}) {
		t.Fatalf("all here: %+v", f)
	}
	// a shared folder inside: its files count through the link
	put(Item{DriveID: "d", ID: "lnk", ParentDrive: "d", ParentID: "sub", Name: "Team", Dir: true, Scope: "me", RemoteDrive: "e", RemoteID: "e!1"})
	put(Item{DriveID: "e", ID: "e!1", Name: "Team", Dir: true, Scope: "shared:e!1"})
	put(Item{DriveID: "e", ID: "e!2", ParentDrive: "e", ParentID: "e!1", Name: "plan", Scope: "shared:e!1"})
	if f := state("d", "a"); f != (FolderSum{Files: 3, NotHere: 1}) {
		t.Fatalf("one only in the cloud, in a shared folder: %+v", f)
	}
	put(Item{DriveID: "d", ID: "s2", ParentDrive: "d", ParentID: "sub", Name: "w", Scope: "me", Content: Available, Dirty: true})
	put(Item{DriveID: "d", ID: "s3", ParentDrive: "d", ParentID: "sub", Name: "v", Scope: "me", Content: Available, Conflict: true})
	if f := state("d", "a"); f != (FolderSum{Files: 5, NotHere: 1, Changing: 1, Conflicts: 1}) {
		t.Fatalf("%+v", f)
	}
	if f := state("e", "e!1"); f != (FolderSum{Files: 1, NotHere: 1}) {
		t.Fatalf("the shared folder itself: %+v", f)
	}
}
