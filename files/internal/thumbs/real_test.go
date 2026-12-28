package thumbs

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

func TestRealMakersWhenAsked(t *testing.T) {
	if os.Getenv("SELL_REAL_THUMBS") != "1" {
		t.Skip("set SELL_REAL_THUMBS=1 to run the installed thumbnailers")
	}
	d := t.TempDir()
	samples := []struct {
		name, mime string
		argv       []string
	}{
		{"a.png", "image/png", []string{"magick", "-size", "640x480", "plasma:", "%"}},
		{"b.jpg", "image/jpeg", []string{"magick", "-size", "640x480", "gradient:red-blue", "%"}},
		{"c.svg", "image/svg+xml", nil},
		{"d.webm", "video/webm", []string{"ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=duration=2:size=320x240:rate=10", "%"}},
	}
	old := time.Now().Add(-time.Hour)
	var items []Item
	for _, s := range samples {
		p := filepath.Join(d, s.name)
		if s.argv == nil {
			_ = os.WriteFile(p, []byte(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="30" fill="teal"/></svg>`), 0o600)
		} else {
			argv := append([]string{}, s.argv...)
			argv[len(argv)-1] = p
			if out, err := exec.Command(argv[0], argv[1:]...).CombinedOutput(); err != nil {
				t.Fatalf("%s: %v %s", s.name, err, out)
			}
		}
		_ = os.Chtimes(p, old, old)
		items = append(items, Item{p, s.mime})
	}
	m := New(filepath.Join(d, "cache"), []string{"/usr/share", "/usr/local/share"}, func(string, string) {})
	t.Log("sandbox:", m.box != "")
	for _, it := range items {
		at := time.Now()
		file := m.One(it)
		if file == "" {
			t.Errorf("%s (%s): no picture", filepath.Base(it.Path), it.Mime)
			continue
		}
		tg, err := tags(file)
		t.Logf("%s: %v %v %v", filepath.Base(it.Path), time.Since(at).Round(time.Millisecond), tg["Thumb::MTime"] != "", err)
	}
	alone := New(filepath.Join(d, "cache-ffmpeg"), nil, func(string, string) {})
	video := items[len(items)-1]
	at := time.Now()
	if alone.One(video) == "" {
		t.Errorf("%s: no picture from ffmpeg alone", filepath.Base(video.Path))
	}
	t.Logf("%s with ffmpeg alone: %v", filepath.Base(video.Path), time.Since(at).Round(time.Millisecond))
}
