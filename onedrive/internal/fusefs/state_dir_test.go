package fusefs

import (
	"testing"

	"sell-drive/internal/store"
)

func TestFolderEmblemState(t *testing.T) {
	for _, c := range []struct {
		pinned bool
		sum    store.FolderSum
		want   string
	}{
		{false, store.FolderSum{}, "online"},
		{false, store.FolderSum{Files: true}, "available"},
		{true, store.FolderSum{Files: true}, "pinned"},
		{true, store.FolderSum{Files: true, NotHere: true}, "pinned"},
		{false, store.FolderSum{Files: true, NotHere: true}, "online"},
		{true, store.FolderSum{Files: true, Changing: true}, "dirty"},
		{false, store.FolderSum{Files: true, Changing: true, Conflicts: true}, "conflict"},
	} {
		if got := folderState(c.pinned, c.sum); got != c.want {
			t.Errorf("%v %+v: %q, want %q", c.pinned, c.sum, got, c.want)
		}
	}
}
