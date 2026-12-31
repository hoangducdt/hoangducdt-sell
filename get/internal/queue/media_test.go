package queue

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"sell-get/internal/fetch"
	"sell-get/internal/media"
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
case "$*" in *nosub*) echo "WARNING: Unable to download video subtitles for 'vi': HTTP Error 429" >&2 ;; esac
case "$*" in *convert-subs*) printf 1 > media.vi.srt; printf 2 > media.en.srt ;; esac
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

func TestSubtitlesCanBeFilesBesideTheVideo(t *testing.T) {
	q, dir, log := studio(t)
	id, err := q.AddMedia("https://video.example/watch", "", "tên", "", fetch.Visit{}, &fetch.Media{Subs: []string{"vi", "en"}, Loose: true, Box: "mkv", Login: "firefox"})
	if err != nil {
		t.Fatal(err)
	}
	until(t, "done", func() bool { return state(q, id) == Done })
	if got := names(t, dir); got != "tên.en.srt|tên.mp4|tên.vi.srt" {
		t.Fatal(got)
	}
	raw, _ := os.ReadFile(log)
	for _, want := range []string{"\n--convert-subs\nsrt\n", "\n--remux-video\nmkv\n", "\n--cookies-from-browser\nfirefox\n", "\n--no-playlist\n"} {
		if !strings.Contains(string(raw), want) {
			t.Fatal("missing", want)
		}
	}
	if strings.Contains(string(raw), "--embed-subs") {
		t.Fatal("the subtitles are in the video as well")
	}
}

func TestASubtitleTheSiteRefusesDoesNotCostTheVideo(t *testing.T) {
	q, dir, log := studio(t)
	id, _ := q.AddMedia("https://video.example/watch", "", "a", "", fetch.Visit{}, &fetch.Media{Subs: []string{"vi", "fr"}, Loose: true})
	until(t, "done", func() bool { return state(q, id) == Done })
	if jobs, _ := q.List(); strings.Join(jobs[0].Missed, ",") != "fr" || !strings.Contains(names(t, dir), "a.vi.srt") {
		t.Fatal(jobs[0], names(t, dir))
	}
	if raw, _ := os.ReadFile(log); !strings.Contains(string(raw), "--ignore-errors") {
		t.Fatal("one refused subtitle ends the download")
	}
	id, _ = q.AddMedia("https://video.example/nosub", "", "b", "", fetch.Visit{}, &fetch.Media{Subs: []string{"vi", "en"}})
	until(t, "done", func() bool { return state(q, id) == Done })
	if jobs, _ := q.List(); strings.Join(jobs[len(jobs)-1].Missed, ",") != "vi" {
		t.Fatal(jobs[len(jobs)-1])
	}
}

func TestSoundFormatIsPassedOnAndUnknownOnesAreRefused(t *testing.T) {
	q, _, log := studio(t)
	id, err := q.AddMedia("https://video.example/watch", "", "", "", fetch.Visit{}, &fetch.Media{Quality: -1, Sound: "mp3"})
	if err != nil {
		t.Fatal(err)
	}
	until(t, "done", func() bool { return state(q, id) == Done })
	if raw, _ := os.ReadFile(log); !strings.Contains(string(raw), "\n--audio-format\nmp3\n") {
		t.Fatal(string(raw))
	}
	for _, m := range []fetch.Media{{Sound: "--exec"}, {Box: "exe"}, {Login: "firefox:/tmp/x"}} {
		if _, err := q.AddMedia("https://video.example/b", "", "", "", fetch.Visit{}, &m); err != ErrVisit {
			t.Fatal(m, err)
		}
	}
}

func TestAPlaylistIsLookedAtAsAList(t *testing.T) {
	bin := t.TempDir()
	os.WriteFile(filepath.Join(bin, "yt-dlp"), []byte(`#!/bin/sh
case "$*" in
*--yes-playlist*) echo '{"title":"L","entries":[{"url":"https://v.example/1","title":"Một","duration":61},{"url":"abc","webpage_url":"https://v.example/2","title":"Hai"},{"url":"abc"}]}' ;;
*) echo '{"title":"V","duration":5,"formats":[{"height":720,"vcodec":"x"}]}' ;;
esac
`), 0o755)
	t.Setenv("PATH", bin+":"+os.Getenv("PATH"))
	f := fetch.File{URL: "https://v.example/watch?v=1&list=9"}
	one, err := media.Look(t.Context(), f, false)
	if err != nil || !one.Listed || len(one.Entries) != 0 || one.Heights[0] != 720 {
		t.Fatal(one, err)
	}
	all, err := media.Look(t.Context(), f, true)
	if err != nil || all.Listed || len(all.Entries) != 2 || all.Entries[0].Title != "Một" || all.Entries[0].Seconds != 61 || all.Entries[1].URL != "https://v.example/2" {
		t.Fatal(all, err)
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

func TestErasingAVideoLeavesASubtitleThatWasThereBefore(t *testing.T) {
	q, dir, _ := studio(t)
	box := filepath.Join(dir, "[phim]")
	os.Mkdir(box, 0o700)
	os.WriteFile(filepath.Join(box, "tên.vi.srt"), []byte("mine"), 0o600)
	id, _ := q.AddMedia("https://video.example/watch", box, "tên", "", fetch.Visit{}, &fetch.Media{Subs: []string{"vi", "en"}, Loose: true})
	until(t, "done", func() bool { return state(q, id) == Done })
	if jobs, _ := q.List(); len(jobs[0].Missed) != 0 {
		t.Fatal("subtitles in a folder with brackets were lost:", jobs[0].Missed, names(t, box))
	}
	var gone []string
	q.Trash = func(paths []string) error { gone = paths; return nil }
	if err := q.Erase(id); err != nil {
		t.Fatal(err)
	}
	if slices.Contains(gone, filepath.Join(box, "tên.vi.srt")) || len(gone) != 3 {
		t.Fatal(gone, names(t, box))
	}
}
