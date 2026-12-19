package queue

import (
	"errors"
	"os"
	"testing"
)

// audit 6.159.10 F-14: the new file's cache file was moved to its cloud ID inside the transaction; the
// commit failed and the file stayed moved — the database still pointed at the old place: the only copy
// lost to it. It moves back now, and the next round sends it.
func TestRekeyMovedBackWhenCommitFails(t *testing.T) {
	e := setup(t)
	e.sync(t)
	it := e.newFile(t, n(e.d.RootID), "notes.txt", "only here")
	local := e.c.Path(it.DriveID, it.ID)
	failed := false
	e.st.FaultCommits(func() error {
		if _, err := os.Stat(local); err != nil && !failed { // (the commit of the move)
			failed = true
			return errors.New("disk full")
		}
		return nil
	})
	_, _ = e.r.Run(ctx)
	if !failed {
		t.Fatal("never moved")
	}
	if b, err := os.ReadFile(local); err != nil || string(b) != "only here" {
		t.Fatalf("the only copy not where the database points: %q %v", b, err)
	}
	e.st.FaultCommits(nil)
	e.run(t)
	id, ok := e.d.Lookup("notes.txt")
	if c, _ := e.d.Content(id); !ok || c != "only here" {
		t.Fatalf("sent %q", c)
	}
}
