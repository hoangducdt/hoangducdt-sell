package daemon

import (
	"testing"
	"time"

	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/ipc"
)

func TestLimitTakenLive(t *testing.T) {
	g := graph.New(graph.Options{BaseURL: "http://127.0.0.1:1", BaseDelay: time.Millisecond})
	d := &Daemon{state: StateOK, G: g}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "limit", Item: "upload", KBps: 500}); err != nil {
		t.Fatal(err)
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "limit", Item: "download", KBps: 2048}); err != nil {
		t.Fatal(err)
	}
	if g.Upload.Rate() != 500*1024 || g.Download.Rate() != 2048*1024 {
		t.Fatalf("%d %d", g.Upload.Rate(), g.Download.Rate())
	}
	if _, err := d.handle(ctx, ipc.Request{Cmd: "limit", Item: "upload"}); err != nil || g.Upload.Rate() != 0 {
		t.Fatalf("none: %v %d", err, g.Upload.Rate())
	}
	for _, bad := range []ipc.Request{{Cmd: "limit", Item: "sideways", KBps: 1}, {Cmd: "limit", Item: "upload", KBps: -1}} {
		if _, err := d.handle(ctx, bad); err == nil {
			t.Fatalf("%+v taken", bad)
		}
	}
}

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
