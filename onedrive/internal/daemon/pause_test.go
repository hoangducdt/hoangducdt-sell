package daemon

import (
	"path/filepath"
	"testing"
	"time"

	"sell-onedrive/internal/ipc"
	"sell-onedrive/internal/store"
)

// Pause for 2 / 8 / 24 hours, as OneDrive's own: the status says until when, the daemon takes up again
// by itself then; a plain pause (or resume) clears the time.
func TestPauseFor(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	d := &Daemon{S: st, Mount: "/mnt/od", state: StateOK, transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1)}
	before := time.Now()
	if _, err := d.handle(ctx, ipc.Request{Cmd: "pause", For: 7200}); err != nil {
		t.Fatal(err)
	}
	s, _ := d.Status(ctx)
	until := s["pausedUntil"].(int64)
	if s["paused"] != true || until < before.Add(2*time.Hour).Unix() || until > time.Now().Add(2*time.Hour).Unix()+1 {
		t.Fatalf("%+v", s)
	}
	if d.resumeIfDue(time.Unix(until-1, 0)) || !d.paused {
		t.Fatal("not yet")
	}
	if !d.resumeIfDue(time.Unix(until+1, 0)) || d.paused { // (the status is in whole seconds, rounded down)
		t.Fatal("due: taken up again")
	}
	if s, _ := d.Status(ctx); s["pausedUntil"] != int64(0) || s["paused"] != false {
		t.Fatalf("%+v", s)
	}
	_, _ = d.handle(ctx, ipc.Request{Cmd: "pause", For: 60})
	_, _ = d.handle(ctx, ipc.Request{Cmd: "pause"})
	if s, _ := d.Status(ctx); s["pausedUntil"] != int64(0) || d.resumeIfDue(time.Now().Add(48*time.Hour)) {
		t.Fatalf("a plain pause lasts: %+v", s)
	}
}

// audit 6.159.10 UX-5: the shell started again while the daemon was paused by the auto-pause did not know
// the pause was its own: on a free network again it never took up. The daemon says who paused it now.
func TestPausedByAuto(t *testing.T) {
	st, err := store.Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	d := &Daemon{S: st, Mount: "/mnt/od", state: StateOK, transfers: map[string]map[string]any{}, wake: make(chan struct{}, 1)}
	_, _ = d.handle(ctx, ipc.Request{Cmd: "pause", By: "auto"})
	if s, _ := d.Status(ctx); s["pausedBy"] != "auto" {
		t.Fatalf("%v", s["pausedBy"])
	}
	_, _ = d.handle(ctx, ipc.Request{Cmd: "pause"})
	if s, _ := d.Status(ctx); s["pausedBy"] != "user" {
		t.Fatalf("the user's own pause: %v", s["pausedBy"])
	}
	_, _ = d.handle(ctx, ipc.Request{Cmd: "resume"})
	if s, _ := d.Status(ctx); s["pausedBy"] != "" {
		t.Fatalf("resumed: %v", s["pausedBy"])
	}
}
