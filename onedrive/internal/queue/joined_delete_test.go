package queue

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"sell-onedrive/internal/store"
)

func TestDeleteWhileJoiningAnIdenticalCloudFileKeepsIt(t *testing.T) {
	e := setup(t)
	e.sync(t)
	root := n(e.d.RootID)
	it := e.newFile(t, root, "a.txt", "same data")
	e.d.AddFile(e.d.RootID, "a.txt", "same data")
	h := e.r.G.NewHash()
	_, _ = h.Write([]byte("same data"))
	hit := 0
	e.srv.Handle("GET /v1.0/drives/"+me+"/items/"+root+":/a.txt:", func(w http.ResponseWriter, _ *http.Request) {
		hit++
		_ = e.st.Update(ctx, func(tx *store.Tx) error { return tx.Delete(it.DriveID, it.ID) })
		id, _ := e.d.Lookup("a.txt")
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"id": id, "name": "a.txt", "size": 9, "eTag": "e", "cTag": "c",
			"file": map[string]any{"hashes": map[string]any{"quickXorHash": h.Text()}}})
	})
	e.run(t)
	if hit == 0 {
		t.Fatal("the upload never met the file already in the cloud")
	}
	time.Sleep(300 * time.Millisecond)
	if _, ok := e.d.Lookup("a.txt"); !ok {
		t.Fatal("a file another device added was deleted from the cloud")
	}
}
