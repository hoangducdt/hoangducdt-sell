package fusefs

import (
	"bytes"
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// audit 6.159.10 F-01: a file opened for writing while a newer version arrived during its download: the
// edit was made on the old bytes but recorded against the new version — its upload replaced the other
// PC's save with no conflict copy. The edit goes on the version recorded.
func TestOpenWriteWhileCloudChanges(t *testing.T) {
	e := setup(t)
	a := filepath.Join(e.mnt, "Docs", "a.txt")
	it := e.byPath(t, a)
	release := make(chan struct{})
	started := make(chan struct{}, 1)
	first := true
	e.srv.Handle("GET /v1.0/drives/"+it.DriveID+"/items/"+it.ID+"/content", func(w http.ResponseWriter, r *http.Request) {
		if first { // the download of v1 is slow; another PC saves meanwhile
			first = false
			started <- struct{}{}
			<-release
			http.ServeContent(w, r, "", time.Time{}, bytes.NewReader([]byte("hello from the cloud")))
			return
		}
		c, _ := e.d.Content(e.ids["a.txt"])
		http.ServeContent(w, r, "", time.Time{}, bytes.NewReader([]byte(c)))
	})
	done := make(chan error, 1)
	go func() {
		f, err := os.OpenFile(a, os.O_WRONLY|os.O_APPEND, 0)
		if err != nil {
			done <- err
			return
		}
		_, err = f.WriteString(" +my edit")
		f.Close()
		done <- err
	}()
	<-started
	e.d.Write(e.ids["a.txt"], "V2 written on another PC")
	e.sync()
	close(release)
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	cur := e.byPath(t, a)
	b, _ := os.ReadFile(e.f.C.Path(cur.DriveID, cur.ID))
	if string(b) != "V2 written on another PC +my edit" {
		t.Fatalf("%q: the edit is recorded against V2", b)
	}
}
