package torrent

import (
	"errors"
	"testing"

	"sell-get/internal/fetch"
)

func TestPathsKeepCleanOnesAndRenameTheRest(t *testing.T) {
	for _, c := range []struct {
		in, out string
		ok      bool
	}{
		{"pack/a.bin", "pack/a.bin", true},
		{"pack/sub/b.bin", "pack/sub/b.bin", true},
		{"pack/ tên.mp4", "pack/tên.mp4", true},
		{"pack/a\u202egnp.exe", "pack/agnp.exe", true},
		{"pack/../../etc/passwd", "", false},
		{"/etc/passwd", "", false},
		{"pack/./a", "", false},
		{"pack//a", "", false},
		{"pack/...", "", false},
		{"", "", false},
		{"pack\\..\\x", "", false},
	} {
		out, ok := Clean(c.in)
		if out != c.out || ok != c.ok {
			t.Errorf("Clean(%q) = %q, %v; want %q, %v", c.in, out, ok, c.out, c.ok)
		}
	}
}

func TestTwoFilesThatCleanToOneNameAreRefused(t *testing.T) {
	_, err := Plan([]Entry{{Path: "p/a.txt"}, {Path: "p/ a.txt"}})
	if err == nil {
		t.Fatal("two files share a name after cleaning")
	}
}

func TestPlanRenamesOnlyWhatChangedAndSkipsPadding(t *testing.T) {
	got, err := Plan([]Entry{{Path: "p/a.txt"}, {Path: "p/.pad/1", Pad: true}, {Path: "p/\u200bb.txt"}})
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[2] != "p/b.txt" {
		t.Fatalf("renames %v", got)
	}
}

func TestPlanRefusesLinksAndUnsafePaths(t *testing.T) {
	for _, files := range [][]Entry{
		{{Path: "p/a", Link: true}},
		{{Path: "p/../a"}},
	} {
		if _, err := Plan(files); err == nil {
			t.Errorf("%v accepted", files)
		}
	}
}

func TestSettingsMendKeepsValuesInRangeAndOnlyAnnounceLinks(t *testing.T) {
	s := Settings{Encryption: "x", Connections: 5, MetaTimeout: 9999, Port: 70000, Up: -1, SeedRatio: -3, SeedMinutes: 99999,
		Trackers: []string{"udp://t.example:80/announce", "file:///etc/passwd", "https://a/announce", "http://a b"}}
	s.Mend()
	if s.Encryption != "allow" || s.Connections != 500 || s.MetaTimeout != 60 || s.Port != 0 || s.Up != 0 || s.SeedRatio != 0 || s.SeedMinutes != 43200 {
		t.Fatalf("%+v", s)
	}
	if len(s.Trackers) != 2 {
		t.Fatalf("trackers %v", s.Trackers)
	}
}

func TestChoosingFilesAfterWaitingStillRenamesUnsafeNamesAndResizes(t *testing.T) {
	sent := make(chan map[string]any, 4)
	task := NewTask(job("magnet:?xt=urn:btih:aa", "/x"), nil, Settings{}, nil)
	task.send = func(o map[string]any) error { sent <- o; return nil }
	task.f.Torrent.Pick = true
	if err, end := task.handle(Event{Ev: "meta", Meta: Meta{Name: "p", Files: []Entry{{Path: "p/\u200ba", Size: 4}, {Path: "p/b", Size: 5}}}}); err != nil || end {
		t.Fatal(err)
	}
	if len(sent) != 0 {
		t.Fatal("started before the files were chosen")
	}
	if err := task.Want([]bool{true, false}); err != nil {
		t.Fatal(err)
	}
	o := <-sent
	if o["op"] != "start" || o["rename"].(map[string]string)["0"] != "p/a" {
		t.Fatalf("order %v", o)
	}
	if task.File().Size != 4 {
		t.Fatalf("size %d", task.File().Size)
	}
}

func TestTheSameTorrentTwiceIsToldApart(t *testing.T) {
	task := NewTask(job("magnet:?xt=urn:btih:aa", "/x"), nil, Settings{}, nil)
	err, end := task.handle(Event{Ev: "error", Code: "twice", Detail: "x"})
	var tr *fetch.Trouble
	if !end || !errors.As(err, &tr) || tr.Code != Same {
		t.Fatalf("%v %v", err, end)
	}
}
