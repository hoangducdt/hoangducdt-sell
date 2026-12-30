package torrent

import "testing"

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
