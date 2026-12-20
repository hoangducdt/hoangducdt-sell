package daemon

import (
	"errors"
	"testing"

	"sell-onedrive/internal/ipc"
	"sell-onedrive/internal/remote"
)

// a drive that can do nothing but the basics: sharing and versions are refused, not a crash
func TestExtrasOnlyWhereTheDriveHasThem(t *testing.T) {
	d := &Daemon{state: StateOK, Mount: "/m", G: struct{ remote.Drive }{}}
	for _, cmd := range []string{"share", "shareEdit", "versions", "openVersion", "restoreVersion"} {
		if _, err := d.handle(ctx, ipc.Request{Cmd: cmd, Path: "/m/a", Version: "1.0"}); !errors.Is(err, ErrUnsupported) {
			t.Errorf("%s: %v", cmd, err)
		}
	}
}
