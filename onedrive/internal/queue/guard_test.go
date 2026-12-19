package queue

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"sell-onedrive/internal/store"
)

func cloudLeft(e *env, names ...string) int {
	left := 0
	for _, name := range names {
		if _, ok := e.d.Lookup(name); ok {
			left++
		}
	}
	return left
}

// audit 6.159.10 F-02: the guard counted once per round, then every deletion queued meanwhile went too —
// rm going on while the first DELETE ran sent 8 with a limit of 3
func TestDeletesQueuedDuringRunAreGuarded(t *testing.T) {
	e := setup(t)
	e.r.DeleteLimit = 3
	var ids, names []string
	for i := 0; i < 8; i++ {
		names = append(names, fmt.Sprintf("f%d.txt", i))
		ids = append(ids, e.d.AddFile(e.d.RootID, names[i], "x"))
	}
	e.sync(t)
	e.deleteHere(t, ids[0])
	e.deleteHere(t, ids[1])
	more := true
	e.srv.Handle("DELETE /v1.0/drives/"+me+"/items/"+n(ids[0]), func(w http.ResponseWriter, r *http.Request) {
		if more { // rm goes on meanwhile
			more = false
			for _, f := range ids[2:] {
				e.deleteHere(t, f)
			}
		}
		w.WriteHeader(204)
	})
	e.run(t)
	if left := cloudLeft(e, names[2:]...); left != 6 {
		t.Fatalf("%d of the 6 queued meanwhile went with no guard", 6-left)
	}
	if st := e.run(t); st.Held != 6 || cloudLeft(e, names[2:]...) != 6 {
		t.Fatalf("%+v: held at the next round", st)
	}
}

// a deleter going file by file (gio trash) stays under the limit in each round: the deletions sent in the
// last minutes count too
func TestSlowMassDeleteHeld(t *testing.T) {
	e := setup(t)
	e.r.DeleteLimit = 3
	var ids, names []string
	for i := 0; i < 4; i++ {
		names = append(names, fmt.Sprintf("f%d.txt", i))
		ids = append(ids, e.d.AddFile(e.d.RootID, names[i], "x"))
	}
	e.sync(t)
	e.deleteHere(t, ids[0])
	e.deleteHere(t, ids[1])
	if st := e.run(t); st.Held != 0 || cloudLeft(e, names...) != 2 {
		t.Fatalf("%+v", st)
	}
	e.deleteHere(t, ids[2])
	e.deleteHere(t, ids[3])
	if st := e.run(t); st.Held == 0 || cloudLeft(e, names[2:]...) != 2 {
		t.Fatalf("%+v: 4 in a few minutes, limit 3", st)
	}
}

// audit 6.159.10 F-R2-02: "Delete" pressed on a notice of 4 let go the 9 deleted by mistake after it — only
// the deletions the user was shown go
func TestConfirmDeletesOnlyWhatWasShown(t *testing.T) {
	e := setup(t)
	e.r.DeleteLimit = 3
	var ids, names []string
	for i := 0; i < 13; i++ {
		names = append(names, fmt.Sprintf("f%d.txt", i))
		ids = append(ids, e.d.AddFile(e.d.RootID, names[i], "x"))
	}
	e.sync(t)
	for _, f := range ids[:4] {
		e.deleteHere(t, f)
	}
	if st := e.run(t); st.Held != 4 {
		t.Fatalf("%+v", st)
	}
	shown := DeletesShown(ctx, e.st)
	for _, f := range ids[4:] {
		e.deleteHere(t, f)
	}
	if n, err := ConfirmDeletesUpTo(ctx, e.st, shown); err != nil || n != 4 {
		t.Fatalf("confirmed %d %v", n, err)
	}
	st := e.run(t)
	if cloudLeft(e, names[:4]...) != 0 || cloudLeft(e, names[4:]...) != 9 || st.Held != 9 {
		t.Fatalf("%+v: the 4 shown go, the 9 after are held", st)
	}
}

// rm -r of a folder under the limit: the files' deletions, never started on their own (the folder's
// DELETE takes them along), leave the queue with it — nothing left held or waiting at the next round
func TestCoveredDeletesLeaveWithTheirFolder(t *testing.T) {
	e := setup(t)
	e.r.DeleteLimit = 5
	dir := e.d.AddFolder(e.d.RootID, "Photos")
	var files []string
	for _, name := range []string{"1.jpg", "2.jpg", "3.jpg"} {
		files = append(files, e.d.AddFile(dir, name, name))
	}
	e.sync(t)
	for _, f := range files {
		e.deleteHere(t, f)
	}
	e.deleteHere(t, dir)
	if st := e.run(t); st.Held != 0 {
		t.Fatalf("%+v", st)
	}
	if st := e.run(t); st.Held != 0 {
		t.Fatalf("%+v: held at the next round", st)
	}
	var q []store.Transfer
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { q, err = tx.Queue(); return })
	if len(q) != 0 {
		t.Fatalf("%d left in the queue", len(q))
	}
}

// audit 6.159.10 F-10: rm -r of a big folder was quadratic in one round (each covered file ran alone
// and scanned every queued deletion: 500 files 0.55 s, 2 000 7.4 s, 50 000 over an hour)
func TestBigFolderDeleteIsQuick(t *testing.T) {
	e := setup(t)
	dir := e.d.AddFolder(e.d.RootID, "Big")
	var files []string
	for i := 0; i < 500; i++ {
		files = append(files, e.d.AddFile(dir, fmt.Sprintf("%d.jpg", i), "x"))
	}
	e.sync(t)
	_ = e.st.Update(ctx, func(tx *store.Tx) error { // (rm -r, in one go: the test's own speed)
		for _, raw := range append(files, dir) {
			it, _ := tx.Get(me, n(raw))
			it.LocalDeleted = true
			_ = tx.Put(it)
			_ = tx.Enqueue(me, it.ID, store.KindDelete)
		}
		return nil
	})
	if _, err := ConfirmDeletes(ctx, e.st); err != nil {
		t.Fatal(err)
	}
	start := time.Now()
	e.run(t)
	e.run(t)
	bound := 300 * time.Millisecond
	if raceOn {
		bound *= 25
	}
	if d := time.Since(start); d > bound {
		t.Fatalf("%v", d)
	}
	if _, ok := e.d.Lookup("Big"); ok {
		t.Fatal("not deleted")
	}
}
