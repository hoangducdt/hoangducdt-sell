package torrent

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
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

func TestFilesThatShareANameAfterCleaningOrByCaseAreNumbered(t *testing.T) {
	got, err := Plan([]Entry{{Path: "p/a.txt"}, {Path: "p/ a.txt"}, {Path: "p/README"}, {Path: "p/readme"}, {Path: "p/A.TXT"}})
	if err != nil {
		t.Fatal(err)
	}
	want := map[int]string{1: "p/a (1).txt", 3: "p/readme (1)", 4: "p/A (2).TXT"}
	if len(got) != len(want) {
		t.Fatalf("renames %v", got)
	}
	for i, p := range want {
		if got[i] != p {
			t.Fatalf("renames %v", got)
		}
	}
}

func TestAFileOrFolderAlreadyInTheDownloadFolderIsNeverOverwritten(t *testing.T) {
	dir := t.TempDir()
	for _, p := range []string{"bao-cao.bin", "gói", "gói (1)", "gói.torrent"} {
		if err := os.WriteFile(filepath.Join(dir, p), []byte("của người dùng"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	root, renames := Place(dir, []Entry{{Path: "bao-cao.bin", Size: 3}}, map[int]string{})
	if root != "bao-cao (1).bin" || renames[0] != "bao-cao (1).bin" {
		t.Fatalf("%s %v", root, renames)
	}
	files := []Entry{{Path: "gói/a"}, {Path: "gói/.pad/0", Pad: true}, {Path: "gói/s/\u200bb"}}
	root, renames = Place(dir, files, map[int]string{2: "gói/s/b"})
	if root != "gói (2)" || renames[0] != "gói (2)/a" || renames[2] != "gói (2)/s/b" || renames[1] != "" {
		t.Fatalf("%s %v", root, renames)
	}
	root, renames = Place(dir, []Entry{{Path: "mới/a"}}, map[int]string{})
	if root != "mới" || len(renames) != 0 {
		t.Fatalf("%s %v", root, renames)
	}
	if got := Free(dir, "gói.torrent"); got != "gói (1).torrent" {
		t.Fatal(got)
	}
}

func TestOnlyTheFirstMetadataMovesTheDownloadAsideAndKeepsTheTorrentBeside(t *testing.T) {
	dir := t.TempDir()
	for _, p := range []string{"p", "p.torrent"} {
		if err := os.WriteFile(filepath.Join(dir, p), []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	sent := make(chan map[string]any, 8)
	task := NewTask(job("magnet:?xt=urn:btih:aa", dir), nil, Settings{KeepTorrent: true}, nil)
	task.send = func(o map[string]any) error { sent <- o; return nil }
	meta := Event{Ev: "meta", Meta: Meta{Name: "p", Files: []Entry{{Path: "p/a", Size: 4}}}}
	if err, _ := task.handle(meta); err != nil {
		t.Fatal(err)
	}
	start, keep := <-sent, <-sent
	if start["rename"].(map[string]string)["0"] != "p (1)/a" || task.File().Name != "p (1)" {
		t.Fatalf("%v %s", start, task.File().Name)
	}
	if keep["path"] != filepath.Join(dir, "p (1).torrent") {
		t.Fatalf("%v", keep)
	}
	if err := os.Mkdir(filepath.Join(dir, "p (1)"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err, _ := task.handle(meta); err != nil {
		t.Fatal(err)
	}
	if again := <-sent; again["rename"].(map[string]string)["0"] != "p (1)/a" || task.File().Name != "p (1)" {
		t.Fatalf("its own folder was moved aside: %v", again)
	}
	if len(sent) != 0 {
		t.Fatalf("the torrent was kept twice: %v", <-sent)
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

func TestALateDetailIsNotTakenForTheNextOne(t *testing.T) {
	task := NewTask(job("magnet:?xt=urn:btih:aa", "/x"), nil, Settings{}, nil)
	task.added = true
	task.send = func(map[string]any) error {
		go task.handle(Event{Ev: "detail", Trackers: []Tracker{{URL: "udp://new"}}})
		return nil
	}
	task.handle(Event{Ev: "detail", Trackers: []Tracker{{URL: "udp://old"}}})
	r, err := task.Detail(context.Background())
	if err != nil || len(r.Trackers) != 1 || r.Trackers[0].URL != "udp://new" {
		t.Fatalf("%v %v", r, err)
	}
}

func TestOpeningPortsOnTheRouterCanBeTurnedOff(t *testing.T) {
	if (Settings{}).Config(0, "")["upnp"] != true || (Settings{NoUPnP: true}).Config(0, "")["upnp"] != false {
		t.Fatal("upnp")
	}
}

func TestDetailsOfATorrentTheHelperDoesNotHaveYetAreEmptyAtOnce(t *testing.T) {
	task := NewTask(job("magnet:?xt=urn:btih:aa", "/x"), nil, Settings{}, nil)
	task.send = func(map[string]any) error {
		t.Fatal("the helper was asked")
		return nil
	}
	r, err := task.Detail(context.Background())
	if err != nil || r.Trackers == nil || r.Peers == nil || len(r.Trackers)+len(r.Peers) != 0 {
		t.Fatalf("%v %v", r, err)
	}
}

func TestDroppingATorrentTakesItsHiddenPiecesButNothingElse(t *testing.T) {
	dir, state := t.TempDir(), t.TempDir()
	v1, v2 := strings.Repeat("ab", 20), strings.Repeat("0c", 32)
	mine := []string{"." + v1 + ".parts", "." + v2[:40] + ".parts"}
	others := []string{"a.bin", "." + strings.Repeat("cd", 20) + ".parts", ".parts"}
	for _, name := range append(slices.Clone(mine), others...) {
		os.WriteFile(filepath.Join(dir, name), []byte("x"), 0o600)
	}
	f := job("magnet:?xt=urn:btih:"+v1, dir)
	f.Torrent.V1, f.Torrent.V2 = v1, v2
	Drop(state, f)
	f.Torrent.V1, f.Torrent.V2 = "", "../"+v2
	Drop(state, f)
	for _, name := range mine {
		if _, err := os.Stat(filepath.Join(dir, name)); err == nil {
			t.Errorf("%s stays", name)
		}
	}
	for _, name := range others {
		if _, err := os.Stat(filepath.Join(dir, name)); err != nil {
			t.Errorf("%s was taken", name)
		}
	}
}
