package graph

import (
	"encoding/json"
	"errors"
	"testing"

	"sell-onedrive/internal/remote"
)

func TestStatusesByMeaning(t *testing.T) {
	for status, want := range map[int]error{404: remote.ErrNotFound, 409: remote.ErrNameTaken, 410: remote.ErrResync, 416: remote.ErrOffset, 507: remote.ErrFull} {
		err := error(&APIError{Status: status})
		for _, k := range []error{remote.ErrNotFound, remote.ErrNameTaken, remote.ErrResync, remote.ErrOffset, remote.ErrFull, remote.ErrSessionExpired} {
			if errors.Is(err, k) != (k == want) {
				t.Errorf("%d is %v: %v", status, k, k != want)
			}
		}
	}
	for status, expired := range map[int]bool{403: true, 404: true, 409: false, 500: false, 507: false} {
		err := sessionErr(&APIError{Status: status})
		if errors.Is(err, remote.ErrSessionExpired) != expired || StatusOf(err) != status {
			t.Errorf("a session answering %d: %v", status, err)
		}
	}
}

func TestItemOfDriveItem(t *testing.T) {
	of := func(js, drive string) remote.Item {
		t.Helper()
		var di DriveItem
		if err := json.Unmarshal([]byte(js), &di); err != nil {
			t.Fatal(err)
		}
		return di.item(drive)
	}
	if it := of(`{"id":"A1B2C3D4E5F6071!5","name":"a","folder":{},"parentReference":{"driveId":"A1B2C3D4E5F6071","id":"A1B2C3D4E5F6071!1"}}`, "other"); it.DriveID != "0a1b2c3d4e5f6071" ||
		it.ID != "0a1b2c3d4e5f6071!5" || it.ParentDrive != it.DriveID || it.ParentID != "0a1b2c3d4e5f6071!1" || !it.Dir {
		t.Errorf("its own drive, normalised: %+v", it)
	}
	if it := of(`{"id":"A1B2C3D4E5F6071!5","deleted":{}}`, "asked"); it.DriveID != "asked" || !it.Deleted {
		t.Errorf("no parent told: the drive asked: %+v", it)
	}
	if it := of(`{"id":"A1B2C3D4E5F6071!5","deleted":{}}`, ""); it.DriveID != "0a1b2c3d4e5f6071" {
		t.Errorf("no drive known: the ID's: %+v", it)
	}
	if it := of(`{"id":"A!1","root":{},"parentReference":{"driveId":"A","id":"A!0"}}`, ""); !it.Root || !it.Dir || it.ParentID != "" || it.ParentDrive != "" {
		t.Errorf("the root has no parent: %+v", it)
	}
	if it := of(`{"id":"A!2","remoteItem":{"id":"B!7","parentReference":{"driveId":"B"}}}`, "a"); it.Link.ID == "" || it.Link.DriveID != NormalizeDriveID("B") || !it.Dir {
		t.Errorf("a folder of another drive: %+v", it)
	}
	for _, js := range []string{`{"id":"A!3","malware":{}}`, `{"id":"A!4","package":{"type":"OneNote"}}`, `{"id":"A!5","name":"x.ONE","file":{}}`} {
		if !of(js, "").Hidden {
			t.Errorf("%s: shown", js)
		}
	}
}
