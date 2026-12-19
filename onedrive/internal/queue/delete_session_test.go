package queue

import (
	"os"
	"strings"
	"testing"

	"sell-onedrive/internal/store"
)

// audit 6.159.10 F-26: the file grew while its session was half sent — the session was dropped but left
// open in the cloud (its parts kept there until it expired). It is deleted now, as when the file changed
// between runs.
func TestSizeChangeDeletesSession(t *testing.T) {
	e := setup(t)
	e.sync(t)
	data := big(4 * unit)
	it := e.newFile(t, n(e.d.RootID), "video.bin", data)
	grown := false
	e.r.OnProgress = func(x *store.Item, kind string, done, total int64) {
		if kind == store.KindUpload && done > 0 && done < total && !grown {
			grown = true
			f, _ := os.OpenFile(e.c.Path(it.DriveID, it.ID), os.O_APPEND|os.O_WRONLY, 0)
			_, _ = f.WriteString("more")
			f.Close()
		}
	}
	e.run(t)
	if !grown {
		t.Fatal("never sent part of it")
	}
	deleted := 0
	for _, r := range e.srv.Requests() {
		if r.Method == "DELETE" && strings.HasPrefix(r.Path, "/upload/") {
			deleted++
		}
	}
	if deleted == 0 {
		t.Fatal("the half-sent session left open in the cloud")
	}
}
