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

// audit 6.159.10 UX-18: the cache size and the days a file deleted elsewhere is kept had no place in Settings
// (onedrive.json by hand, then a restart) — set while running now, as the speed limits
func TestCacheRulesTakenLive(t *testing.T) {
	d := &Daemon{state: StateOK, CacheLimit: 20 << 30, KeepGone: 7 * 24 * time.Hour}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "limit", Item: "cacheGB", Value: 5}); err != nil {
		t.Fatal(err)
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "limit", Item: "keepDays", Value: 30}); err != nil {
		t.Fatal(err)
	}
	if limit, keep := d.cacheRules(); limit != 5<<30 || keep != 30*24*time.Hour {
		t.Fatalf("%d %v", limit, keep)
	}
	for _, bad := range []ipc.Request{{Cmd: "limit", Item: "cacheGB"}, {Cmd: "limit", Item: "keepDays", Value: -1}} {
		if _, err := d.handle(ctx, bad); err == nil {
			t.Fatalf("%+v taken", bad)
		}
	}
}
