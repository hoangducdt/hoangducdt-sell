package fusefs

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestPinSkipsChangesHere(t *testing.T) {
	e := setup(t)
	docs := filepath.Join(e.mnt, "Docs")
	a := filepath.Join(docs, "a.txt")
	if err := os.WriteFile(a, []byte("my change"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := setx(t, docs, XattrPinned, "1"); err != nil {
		t.Fatal(err)
	}
	if q := e.queued(t, e.byPath(t, a)); strings.Contains(strings.Join(q, ","), "download") {
		t.Fatalf("queue %v: a download for the file changed here", q)
	}
}

func TestTouchKeepsCloudTimeOfCleanFile(t *testing.T) {
	e := setup(t)
	a := filepath.Join(e.mnt, "Docs", "a.txt")
	before := e.byPath(t, a).MTime
	if err := os.Chtimes(a, time.Now(), time.Date(2001, 2, 3, 4, 5, 6, 0, time.UTC)); err != nil {
		t.Fatal(err)
	}
	if got := e.byPath(t, a).MTime; !got.Equal(before) {
		t.Fatalf("time %v, the cloud's %v", got, before)
	}
}
