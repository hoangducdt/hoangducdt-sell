package queue

import (
	"strings"
	"testing"
)

func TestOwnUploadNotAConflict(t *testing.T) {
	for _, synced := range []bool{false, true} {
		e := setup(t)
		raw := e.d.AddFile(e.d.RootID, "report.docx", "v1")
		e.sync(t)
		it := e.get(t, n(raw))
		e.write(t, it, "my edit")
		e.d.Write(raw, "my edit")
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
