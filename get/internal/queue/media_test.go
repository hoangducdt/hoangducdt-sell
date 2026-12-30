package queue

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"sell-get/internal/fetch"
)

const engine = `#!/bin/sh
for a; do printf '%s\n' "$a"; done > "$LOG"
for a; do
    if [ "$prev" = "--cookies" ]; then cp "$a" "$LOG.cookies"; fi
    prev="$a"
done
case "$*" in *forbidden*) echo "ERROR: HTTP Error 403: Forbidden" >&2; exit 1 ;; esac
printf 'SELL\ttitle\tPhim: hay/lắm\n'
case "$*" in *slow*) [ -e half ] || { touch half; printf 'SELL\t10\t100\tNA\tv\n'; exec sleep 30; } ;; esac
printf 'SELL\t10\t100\tNA\tv\n'
printf 'SELL\t100\t100\tNA\tv\n'
printf 'SELL\t50\t50\tNA\ta\n'
printf video > "$PWD/media.mp4"
printf 'SELL\tfile\t%s\n' "$PWD/media.mp4"
`

func studio(t *testing.T) (*Queue, string, string) {
	t.Helper()
	bin, log := t.TempDir(), filepath.Join(t.TempDir(), "log")
	if err := os.WriteFile(filepath.Join(bin, "yt-dlp"), []byte(engine), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", bin+":"+os.Getenv("PATH"))
	t.Setenv("LOG", log)
	dir := t.TempDir()
	q := open(t, filepath.Join(t.TempDir(), "jobs.json"), dir)
	t.Cleanup(q.Close)
	return q, dir, log
}

func names(t *testing.T, dir string) string {
	t.Helper()
	list, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	var out []string
	for _, e := range list {
		out = append(out, e.Name())
	}
	return strings.Join(out, "|")
}

func TestAVideoArrivesUnderItsTitleAndLeavesNothingBehind(t *testing.T) {
	q, dir, log := studio(t)
	id, err := q.AddMedia("https://video.example/watch", "", "", "", fetch.Visit{Page: "https://video.example/", Cookie: "a=1; b=2"}, &fetch.Media{Quality: 720, Subs: []string{"vi", "en"}})
	if err != nil {
		t.Fatal(err)
	}
	until(t, "done", func() bool { return state(q, id) == Done })
	got := names(t, dir)
	if strings.Contains(got, "|") || !strings.HasSuffix(got, ".mp4") || !strings.Contains(got, "lắm") {
		t.Fatal(got)
	}
	raw, _ := os.ReadFile(log)
	for _, want := range []string{"height<=720", "\nvi,en\n", "\n--\nhttps://video.example/watch\n"} {
		if !strings.Contains(string(raw), want) {
			t.Fatal("missing", want)
		}
	}
	if strings.Contains(string(raw), "a=1") {
		t.Fatal("the cookie is on the command line")
	}
	cookies, _ := os.ReadFile(log + ".cookies")
	if !strings.Contains(string(cookies), "video.example\tFALSE\t/\tTRUE\t") || !strings.Contains(string(cookies), "\tb\t2\n") {
		t.Fatal(string(cookies))
	}
}

func TestAVideoPausedGoesOnInTheSamePlace(t *testing.T) {
	q, dir, _ := studio(t)
	id, _ := q.AddMedia("https://video.example/slow", "", "tên", "", fetch.Visit{}, &fetch.Media{})
	until(t, "some of it", func() bool { jobs, _ := q.List(); return jobs[0].Got == 10 })
	q.Pause(id)
	until(t, "stopped", func() bool { moving, _ := q.Busy(); return !moving })
	before := names(t, dir)
	if !strings.HasPrefix(before, ".sell-media-") || strings.Contains(before, "|") {
		t.Fatal(before)
	}
	q.Resume(id)
	until(t, "done", func() bool { return state(q, id) == Done })
	if got := names(t, dir); got != "tên.mp4" {
		t.Fatal(got)
	}
}

func TestARemovedVideoTakesItsUnfinishedPartsAlong(t *testing.T) {
	q, dir, _ := studio(t)
	id, _ := q.AddMedia("https://video.example/slow", "", "", "", fetch.Visit{}, &fetch.Media{})
	until(t, "some of it", func() bool { jobs, _ := q.List(); return jobs[0].Got == 10 })
	q.Remove(id)
	until(t, "gone", func() bool { return names(t, dir) == "" })
}

func TestVideoTroubleIsNamed(t *testing.T) {
	q, _, _ := studio(t)
	id, _ := q.AddMedia("https://video.example/forbidden", "", "", "", fetch.Visit{}, &fetch.Media{})
	until(t, "failed", func() bool { return state(q, id) == Failed })
	if jobs, _ := q.List(); jobs[0].Trouble != fetch.Denied {
		t.Fatal(jobs[0].Trouble)
	}
	t.Setenv("PATH", t.TempDir())
	id, _ = q.AddMedia("https://video.example/other", "", "", "", fetch.Visit{}, &fetch.Media{})
	until(t, "failed", func() bool { return state(q, id) == Failed })
	if jobs, _ := q.List(); jobs[len(jobs)-1].Trouble != "engine" {
		t.Fatal(jobs[len(jobs)-1].Trouble)
	}
}

func TestSubtitleNamesCannotCarryAnything(t *testing.T) {
	q, _, _ := studio(t)
	if _, err := q.AddMedia("https://video.example/a", "", "", "", fetch.Visit{}, &fetch.Media{Subs: []string{"--exec"}}); err != ErrVisit {
		t.Fatal(err)
	}
}

func TestAVideoWithANewLinkStartsAfresh(t *testing.T) {
	q, dir, _ := studio(t)
	id, _ := q.AddMedia("https://video.example/slow", "", "tên", "", fetch.Visit{}, &fetch.Media{})
	until(t, "some of it", func() bool { jobs, _ := q.List(); return jobs[0].Got == 10 })
	q.Pause(id)
	until(t, "stopped", func() bool { moving, _ := q.Busy(); return !moving })
	if err := q.Relink(id, "https://video.example/new"); err != nil {
		t.Fatal(err)
	}
	until(t, "done", func() bool { return state(q, id) == Done })
	if got := names(t, dir); got != "tên.mp4" {
		t.Fatal("parts of the old video are left: ", got)
	}
}
