package fusefs

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestSafeSaveDuringDownloadKeepsNewContent(t *testing.T) {
	e := setup(t)
	a := e.byPath(t, filepath.Join(e.mnt, "Docs", "a.txt"))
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
	go func() { _, _ = os.ReadFile(filepath.Join(e.mnt, "Docs", "a.txt")) }()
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
	time.Sleep(200 * time.Millisecond)
	b, err := os.ReadFile(e.f.C.Path(a.DriveID, a.ID))
	if err != nil || !strings.HasPrefix(string(b), "NEW CONTENT") {
		t.Fatalf("the new content: %q %v", b, err)
	}
}
