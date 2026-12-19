package queue

import (
	"strings"
	"testing"
)

// audit 6.159.10 F-16: the upload reached the cloud but the daemon died before it wrote that down — the
// next round took its own upload for a change made there and kept "both": a conflict copy of itself.
// The cloud's bytes are the same as here (QuickXorHash): it is taken as sent.
func TestOwnUploadNotAConflict(t *testing.T) {
	for _, synced := range []bool{false, true} { // (the next round may sync before it sends)
		e := setup(t)
		raw := e.d.AddFile(e.d.RootID, "report.docx", "v1")
		e.sync(t)
		it := e.get(t, n(raw))
		e.write(t, it, "my edit")
		e.d.Write(raw, "my edit") // what the upload left in the cloud before the daemon died
		if synced {
			e.sync(t)
		}
		st := e.run(t)
		if st.Conflicts != 0 {
			t.Fatalf("synced %v: %+v", synced, st)
		}
		for _, r := range e.srv.Requests() {
			if strings.Contains(r.Path, "conflict") {
				t.Fatalf("synced %v: %s %s", synced, r.Method, r.Path)
			}
		}
		if _, ok := e.d.Lookup("report (conflict testhost 2026-12-19).docx"); ok {
			t.Fatalf("synced %v: a conflict copy of its own upload", synced)
		}
		if cur := e.get(t, n(raw)); cur.Dirty || cur.Conflict {
			t.Fatalf("synced %v: %+v", synced, cur)
		}
	}
}
