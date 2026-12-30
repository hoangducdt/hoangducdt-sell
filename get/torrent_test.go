package main

import (
	"encoding/json"
	"net"
	"os"
	"path/filepath"
	"testing"

	"sell-get/internal/fetch"
	"sell-get/internal/queue"
)

func hubFor(t *testing.T) *hub {
	t.Helper()
	q, err := queue.Open(filepath.Join(t.TempDir(), "jobs.json"), t.TempDir(), fetch.Tuning{})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(q.Close)
	return &hub{q: q, conns: map[chan []byte]net.Conn{}}
}

func asMap(t *testing.T, x any) map[string]any {
	t.Helper()
	raw, _ := json.Marshal(x)
	var m map[string]any
	json.Unmarshal(raw, &m)
	return m
}

func TestTorrentOrders(t *testing.T) {
	h := hubFor(t)
	noWeb := true
	h.obey(order{Op: "set", Torrent: &torrentSettings{NoWeb: &noWeb}})
	dir := t.TempDir()
	magnet := "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=phim"
	added := asMap(t, h.obey(order{Op: "add", URL: magnet, Dir: &dir, Pick: true}))
	if added["ev"] != "added" {
		t.Fatalf("%v", added)
	}
	id := int64(added["id"].(float64))
	files := asMap(t, h.obey(order{Op: "files", ID: id}))
	if files["ev"] != "files" || files["pick"] != true {
		t.Fatalf("%v", files)
	}
	if r := asMap(t, h.obey(order{Op: "want", ID: id, Want: []bool{true}})); r["ev"] != "refused" {
		t.Fatalf("a choice before the file list was taken: %v", r)
	}
	if r := asMap(t, h.obey(order{Op: "sequential", ID: id, On: true})); r["ev"] != "ok" {
		t.Fatalf("%v", r)
	}
	if r := asMap(t, h.obey(order{Op: "detail", ID: id})); r["ev"] != "detail" {
		t.Fatalf("%v", r)
	}
	if r := asMap(t, h.obey(order{Op: "files", ID: 999})); r["ev"] != "refused" {
		t.Fatalf("%v", r)
	}
	ratio := 150
	h.obey(order{Op: "set", Torrent: &torrentSettings{SeedRatio: &ratio, Encryption: "force", Trackers: []string{"udp://t:1/announce", "x"}}})
	s := asMap(t, h.list())["settings"].(map[string]any)["torrent"].(map[string]any)
	if s["seedRatio"] != float64(150) || s["encryption"] != "force" || len(s["trackers"].([]any)) != 1 {
		t.Fatalf("%v", s)
	}
}

func TestAddTurnsARelativeTorrentPathIntoAnAbsoluteOne(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	if err := os.WriteFile("a.torrent", []byte("d"), 0o600); err != nil {
		t.Fatal(err)
	}
	got := sources([]string{"a.torrent", "https://x/y", "magnet:?xt=urn:btih:aa", "missing.torrent"})
	want := []string{filepath.Join(dir, "a.torrent"), "https://x/y", "magnet:?xt=urn:btih:aa", "missing.torrent"}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("%v", got)
		}
	}
}
