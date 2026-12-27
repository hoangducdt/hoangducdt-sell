package portal

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func script(t *testing.T, body string) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), "app.sh")
	if err := os.WriteFile(p, []byte("#!/bin/sh\n"+body+"\n"), 0o700); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestAppHandsTheRequestOverAndReadsTheAnswer(t *testing.T) {
	app := App{Script: script(t, `[ "$1" = files ] || exit 9
case "$SELL_PICK" in *'"mode":"save"'*) ;; *) exit 8 ;; esac
printf '{"uris":["file:///h/a.txt"],"filter":2}' > "$SELL_PICK_OUT"`)}
	ans, chosen, err := app.Pick(t.Context(), Ask{Mode: "save", Filter: -1})
	if err != nil || !chosen || len(ans.URIs) != 1 || ans.URIs[0] != "file:///h/a.txt" || ans.Filter != 2 {
		t.Fatal(ans, chosen, err)
	}
}

func TestAppClosedWithoutAnswerIsACancel(t *testing.T) {
	ans, chosen, err := App{Script: script(t, "exit 0")}.Pick(t.Context(), Ask{Mode: "open"})
	if err != nil || chosen {
		t.Fatal(ans, chosen, err)
	}
}

func TestAppThatFailsIsAnError(t *testing.T) {
	if _, _, err := (App{Script: script(t, "exit 3")}).Pick(t.Context(), Ask{Mode: "open"}); err == nil {
		t.Fatal("a chooser that failed must say so, so the call falls back")
	}
	if _, _, err := (App{Script: filepath.Join(t.TempDir(), "missing")}).Pick(t.Context(), Ask{Mode: "open"}); err == nil {
		t.Fatal("a missing chooser must say so")
	}
	if _, _, err := (App{Script: script(t, `printf 'nope' > "$SELL_PICK_OUT"`)}).Pick(t.Context(), Ask{Mode: "open"}); err == nil {
		t.Fatal("a broken answer must say so")
	}
}

func TestAppStopsWhenTheCallIsClosed(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	start := time.Now()
	time.AfterFunc(100*time.Millisecond, cancel)
	_, chosen, _ := App{Script: script(t, "exec sleep 30")}.Pick(ctx, Ask{Mode: "open"})
	if chosen || time.Since(start) > 10*time.Second {
		t.Fatal("the chooser kept running after Close")
	}
}
