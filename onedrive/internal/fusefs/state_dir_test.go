package fusefs

import (
	"testing"

	"sell-onedrive/internal/store"
)

func TestFolderEmblemState(t *testing.T) {
	for _, c := range []struct {
		pinned bool
		sum    store.FolderSum
		want   string
	}{
		{false, store.FolderSum{}, "online"},
		{false, store.FolderSum{Files: 3}, "available"},
		{true, store.FolderSum{Files: 3}, "pinned"},
		{true, store.FolderSum{Files: 3, NotHere: 1}, "pinned"}, // (being downloaded: still always kept)
		{false, store.FolderSum{Files: 3, NotHere: 1}, "online"},
		{true, store.FolderSum{Files: 3, Changing: 1}, "dirty"},
		{false, store.FolderSum{Files: 3, Changing: 1, Conflicts: 1}, "conflict"},
	} {
		if got := folderState(c.pinned, c.sum); got != c.want {
			t.Errorf("%v %+v: %q, want %q", c.pinned, c.sum, got, c.want)
		}
	}
}
