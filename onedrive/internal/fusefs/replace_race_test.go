package fusefs

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// audit 6.159.10 F-15: an editor's safe-save (a new file renamed over the old one) did not wait for a
// download of the old version under way: it opened the file after the rename and wrote the cloud's old
// bytes over the new content. The rename now waits for it, and no download of it starts meanwhile.
func TestSafeSaveDuringDownloadKeepsNewContent(t *testing.T) {
	e := setup(t)
	a := e.byPath(t, filepath.Join(e.mnt, "Docs", "a.txt")) // never read here
	started, release := make(chan struct{}), make(chan struct{})
	var once bool
	e.srv.Handle("GET /v1.0/drives/"+a.DriveID+"/items/"+a.ID+"/content", func(w http.ResponseWriter, r *http.Request) {
		if !once {
			once = true
			close(started)
		}
		<-release
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(strings.Repeat("X", int(a.Size))))
	})
	go func() { _, _ = os.ReadFile(filepath.Join(e.mnt, "Docs", "a.txt")) }() // the download of the old one
	select {
	case <-started:
	case <-time.After(5 * time.Second):
		t.Fatal("no download")
	}
	tmp := filepath.Join(e.mnt, "Docs", ".a.txt.swp")
	if err := os.WriteFile(tmp, []byte("NEW CONTENT"), 0o644); err != nil {
		t.Fatal(err)
	}
	renamed := make(chan error, 1)
	go func() { renamed <- os.Rename(tmp, filepath.Join(e.mnt, "Docs", "a.txt")) }()
	time.Sleep(100 * time.Millisecond)
	close(release)
	if err := <-renamed; err != nil {
		t.Fatal(err)
	}
	time.Sleep(200 * time.Millisecond) // (the download writing, if it may)
	b, err := os.ReadFile(e.f.C.Path(a.DriveID, a.ID))
	if err != nil || !strings.HasPrefix(string(b), "NEW CONTENT") {
		t.Fatalf("the new content: %q %v", b, err)
	}
}
