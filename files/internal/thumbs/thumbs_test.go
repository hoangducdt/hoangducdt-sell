package thumbs

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func setup(t *testing.T, script string) (*Maker, string, string) {
	d := t.TempDir()
	run := filepath.Join(d, "make")
	pic, _ := base64.StdEncoding.DecodeString(blank)
	_ = os.WriteFile(filepath.Join(d, "pic"), pic, 0o600)
	_ = os.WriteFile(run, []byte("#!/bin/sh\necho x >> '"+d+"/calls'\n"+script), 0o700)
	_ = os.MkdirAll(filepath.Join(d, "share", "thumbnailers"), 0o700)
	_ = os.WriteFile(filepath.Join(d, "share", "thumbnailers", "a.thumbnailer"),
		[]byte("[Thumbnailer Entry]\nTryExec="+run+"\nExec=\""+run+"\" %i %o %s\nMimeType=image/x-a;\n"), 0o600)
	f := filepath.Join(d, "ảnh #1.a")
	_ = os.WriteFile(f, []byte("data"), 0o600)
	old := time.Now().Add(-time.Hour)
	_ = os.Chtimes(f, old, old)
	return New(filepath.Join(d, "cache"), []string{filepath.Join(d, "share")}, func(string, string) {}), f, d
}

func calls(d string) int { b, _ := os.ReadFile(filepath.Join(d, "calls")); return len(b) / 2 }

func TestMadeOnceThenReusedUntilTheFileChanges(t *testing.T) {
	m, f, d := setup(t, `[ "$3" = 256 ] && [ "$(cat "$1")" = data ] && cp "$(dirname "$0")/pic" "$2"`)
	it := Item{f, "image/x-a"}
	p := m.One(it)
	if p == "" || m.One(it) != p || calls(d) != 1 {
		t.Fatal(p, calls(d))
	}
	if x, err := tags(p); err != nil || x["Thumb::URI"] == "" || x["Thumb::MTime"] == "" {
		t.Fatal(x, err)
	}
	old := time.Now().Add(-time.Minute)
	_ = os.Chtimes(f, old, old)
	if m.One(it); calls(d) != 2 {
		t.Fatal(calls(d))
	}
	if m.One(Item{f, "image/x-other"}) == "" {
		t.Fatal("a picture already made needs no maker")
	}
}

func TestAFailureIsRememberedAndAYoungFileWaits(t *testing.T) {
	m, f, d := setup(t, "exit 1")
	first := m.One(Item{f, "image/x-a"})
	second := m.One(Item{f, "image/x-a"})
	if first != "" || second != "" || calls(d) != 1 {
		t.Fatal(calls(d))
	}
	now := time.Now()
	_ = os.Chtimes(f, now, now)
	if m.One(Item{f, "image/x-a"}); calls(d) != 1 {
		t.Fatal("read a file still being written")
	}
}

func TestSplitExec(t *testing.T) {
	got := split(`a "b c" 'd\e' f\ g ""`)
	want := []string{"a", "b c", `d\e`, "f g", ""}
	if len(got) != len(want) {
		t.Fatalf("%q", got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("%q", got)
		}
	}
}

func TestAVideoWithoutAThumbnailerUsesFfmpeg(t *testing.T) {
	d := t.TempDir()
	bin := filepath.Join(d, "bin")
	_ = os.MkdirAll(bin, 0o700)
	pic, _ := base64.StdEncoding.DecodeString(blank)
	_ = os.WriteFile(filepath.Join(d, "pic"), pic, 0o600)
	_ = os.WriteFile(filepath.Join(bin, "ffmpeg"), []byte("#!/bin/sh\nprintf '%s\\n' \"$@\" > '"+d+"/args'\nfor a; do o=$a; done\ncp '"+d+"/pic' \"$o\"\n"), 0o700)
	t.Setenv("PATH", bin+":/usr/bin:/bin")
	v := filepath.Join(d, "phim $(x).mkv")
	_ = os.WriteFile(v, []byte("data"), 0o600)
	old := time.Now().Add(-time.Hour)
	_ = os.Chtimes(v, old, old)
	m := New(filepath.Join(d, "cache"), []string{filepath.Join(d, "none")}, func(string, string) {})
	m.box = ""
	if file := m.One(Item{v, "video/x-matroska"}); file == "" {
		t.Fatal("no picture for a video when only ffmpeg is installed")
	}
	args, _ := os.ReadFile(filepath.Join(d, "args"))
	if !strings.Contains(string(args), v+"\n") || !strings.Contains(string(args), "256") {
		t.Fatalf("ffmpeg args: %q", args)
	}
	txt := filepath.Join(d, "a.txt")
	_ = os.WriteFile(txt, []byte("data"), 0o600)
	_ = os.Chtimes(txt, old, old)
	if m.One(Item{txt, "text/plain"}) != "" {
		t.Fatal("only videos go to ffmpeg")
	}
}
