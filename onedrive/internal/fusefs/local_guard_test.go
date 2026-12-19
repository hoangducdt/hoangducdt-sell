package fusefs

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// audit 6.159.10 F-18: guards for the true copy here (changed, not uploaded) the tests never caught.

// pinning a folder downloads what is not here — never a file changed here (its bytes are the change)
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

// touch / cp -p on a file not changed here: it keeps the cloud's time (nothing will send the new one)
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
