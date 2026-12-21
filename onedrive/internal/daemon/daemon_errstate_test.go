package daemon

import (
	"errors"
	"fmt"
	"syscall"
	"testing"
)

// audit 6.160.8 R3c-L4: the disk of the store full, Settings showed the raw "delta me: database or disk is
// full (13)". Its own state now, said in words there.
func TestDiskFullHasItsOwnState(t *testing.T) {
	for _, err := range []error{errors.New("delta me: database or disk is full (13)"),
		fmt.Errorf("write: %w", syscall.ENOSPC)} {
		if s, text := failState(err); s != StateDiskFull || text != "" {
			t.Fatalf("%v: %s %q", err, s, text)
		}
	}
	if s, text := failState(errors.New("boom")); s != StateError || text != "boom" {
		t.Fatalf("%s %q", s, text)
	}
}
