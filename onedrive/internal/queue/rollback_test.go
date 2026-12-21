package queue

import (
	"errors"
	"os"
	"testing"
)

func TestRekeyMovedBackWhenCommitFails(t *testing.T) {
	e := setup(t)
	e.sync(t)
	it := e.newFile(t, n(e.d.RootID), "notes.txt", "only here")
	local := e.c.Path(it.DriveID, it.ID)
	failed := false
	e.st.FaultCommits(func() error {
		if _, err := os.Stat(local); err != nil && !failed {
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
