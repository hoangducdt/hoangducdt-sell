package daemon

import (
	"testing"
	"time"

	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/ipc"
)

// audit 6.159.10 UX-6: a speed limit chosen in Settings restarted the service — the drive dropped for a
// few seconds, open files failed, a pause was lost. It is taken while running now.
func TestLimitTakenLive(t *testing.T) {
	d := &Daemon{state: StateOK, G: graph.New(graph.Options{BaseURL: "http://127.0.0.1:1", BaseDelay: time.Millisecond})}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "limit", Item: "upload", KBps: 500}); err != nil {
		t.Fatal(err)
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "limit", Item: "download", KBps: 2048}); err != nil {
		t.Fatal(err)
	}
	if d.G.Upload.Rate() != 500*1024 || d.G.Download.Rate() != 2048*1024 {
		t.Fatalf("%d %d", d.G.Upload.Rate(), d.G.Download.Rate())
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "limit", Item: "upload"}); err != nil || d.G.Upload.Rate() != 0 {
		t.Fatalf("none: %v %d", err, d.G.Upload.Rate())
	}
	for _, bad := range []ipc.Request{{Cmd: "limit", Item: "sideways", KBps: 1}, {Cmd: "limit", Item: "upload", KBps: -1}} {
		if _, err := d.handle(ctx, bad); err == nil {
			t.Fatalf("%+v taken", bad)
		}
	}
}
