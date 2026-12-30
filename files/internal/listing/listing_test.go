package listing

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sell-files/internal/ops"
	"slices"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/unix"
	"sell-files/internal/cloud"
)

func TestReadSortsNaturallyAndMarksOddOnes(t *testing.T) {
	d := t.TempDir()
	for _, n := range []string{"tệp 10.PNG", "tệp 2.png", "Đá.txt", "đá 2.txt", "e.txt", ".an", "giau", "x.c", "x.C"} {
		_ = os.WriteFile(filepath.Join(d, n), []byte("abc"), 0o600)
	}
	_ = os.WriteFile(filepath.Join(d, ".hidden"), []byte("giau\n"), 0o600)
	_ = os.WriteFile(filepath.Join(d, ".sell-part-0123456789abcdef"), nil, 0o600)
	half, err := ops.NewPart(d)
	if err != nil {
		t.Fatal(err)
	}
	defer half.Close()
	_ = os.Mkdir(filepath.Join(d, "real"), 0o700)
	_ = os.Symlink("real", filepath.Join(d, "to"))
	_ = os.Symlink("none", filepath.Join(d, "dead"))
	mime := filepath.Join(d, "share")
	_ = os.MkdirAll(filepath.Join(mime, "mime"), 0o700)
	_ = os.WriteFile(filepath.Join(mime, "mime", "globs2"), []byte("#c\n50:image/png:*.png\n50:text/plain:*.txt\n10:x/low:*.txt\n50:text/x-c:*.c:cs\n"), 0o600)
	list, err := Read(d, LoadTypes([]string{mime}))
	if err != nil {
		t.Fatal(err)
	}
	by := map[string]Entry{}
	var names []string
	for _, e := range list {
		by[e.Name] = e
		if strings.HasSuffix(strings.ToLower(e.Name), ".png") || strings.HasSuffix(e.Name, ".txt") {
			names = append(names, e.Name)
		}
	}
	if got := strings.Join(names, "|"); got != "Đá.txt|đá 2.txt|e.txt|tệp 2.png|tệp 10.PNG" && got != "đá 2.txt|Đá.txt|e.txt|tệp 2.png|tệp 10.PNG" {
		t.Error(got)
	}
	if e := by["to"]; !e.Dir || !e.Link || e.Broken || e.Mime != "inode/directory" {
		t.Errorf("%+v", e)
	}
	if e := by["dead"]; !e.Link || !e.Broken || e.Dir {
		t.Errorf("%+v", e)
	}
	if !by["giau"].Hidden || !by[".an"].Hidden || by["e.txt"].Hidden {
		t.Error("hidden")
	}
	if by["tệp 10.PNG"].Mime != "image/png" || by["e.txt"].Mime != "text/plain" || by["e.txt"].Size != 3 {
		t.Errorf("%+v", by["e.txt"])
	}
	if _, ok := by[filepath.Base(half.Name())]; ok {
		t.Error("a half file is listed")
	}
	if _, ok := by[".sell-part-0123456789abcdef"]; !ok {
		t.Error("a file of the user's that only looks like a half file is hidden")
	}
}

func TestReadTenThousand(t *testing.T) {
	d := t.TempDir()
	for i := range 10000 {
		if err := os.WriteFile(filepath.Join(d, fmt.Sprintf("tệp %d.txt", i)), nil, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	at := time.Now()
	list, err := Read(d, LoadTypes(nil))
	if err != nil || len(list) != 10000 || list[9999].Name != "tệp 9999.txt" {
		t.Fatal(len(list), err)
	}
	t.Log(time.Since(at))
}

func TestZeroSortsBeforeOtherNumbersFollowedByText(t *testing.T) {
	var list []Entry
	for _, n := range []string{"x5y", "x0y", "tệp 10.txt", "tệp 0.txt", "tệp 2.txt", "a0b", "a1b", "a01", "a2", "a", "A0", "b007", "b7", "b07"} {
		list = append(list, Entry{Name: n})
	}
	sortNames(list)
	var got []string
	for i, e := range list {
		if e.Order != i {
			t.Fatalf("order %d at %d", e.Order, i)
		}
		got = append(got, e.Name)
	}
	if s := strings.Join(got, "|"); s != "a|A0|a0b|a01|a1b|a2|b7|b07|b007|tệp 0.txt|tệp 2.txt|tệp 10.txt|x0y|x5y" {
		t.Error(s)
	}
}

func TestCloudStateOnlyWhenAsked(t *testing.T) {
	d := t.TempDir()
	f := filepath.Join(d, "a.txt")
	_ = os.WriteFile(f, []byte("x"), 0o600)
	_ = os.WriteFile(filepath.Join(d, "b.txt"), []byte("x"), 0o600)
	if err := unix.Setxattr(f, cloud.State, []byte("pinned"), 0); err != nil {
		t.Skip("no user xattrs here: ", err)
	}
	_ = unix.Setxattr(f, cloud.Pinned, []byte("1"), 0)
	plain, _ := ReadWith(d, LoadTypes(nil), false)
	if plain[0].Cloud != "" || plain[0].Kept {
		t.Fatal("xattrs read off a cloud drive", plain[0])
	}
	list, _ := ReadWith(d, LoadTypes(nil), true)
	if list[0].Cloud != "pinned" || !list[0].Kept || list[1].Cloud != "" {
		t.Fatal(list)
	}
}

func TestEntriesCarryTheTypesTheirTypeIsAKindOf(t *testing.T) {
	d := t.TempDir()
	for _, n := range []string{"a.md", "b.py", "c.png", "d.txt", "e.svg"} {
		_ = os.WriteFile(filepath.Join(d, n), []byte("x"), 0o600)
	}
	share := filepath.Join(d, "share")
	_ = os.MkdirAll(filepath.Join(share, "mime"), 0o700)
	_ = os.WriteFile(filepath.Join(share, "mime", "globs2"), []byte("50:text/markdown:*.md\n50:text/x-python3:*.py\n50:image/png:*.png\n50:text/plain:*.txt\n50:image/svg+xml:*.svg\n"), 0o600)
	_ = os.WriteFile(filepath.Join(share, "mime", "subclasses"), []byte("text/x-python3 text/x-python\ntext/x-python application/x-executable\nimage/svg+xml application/xml\napplication/xml text/plain\n"), 0o600)
	list, err := Read(d, LoadTypes([]string{share}))
	if err != nil {
		t.Fatal(err)
	}
	by := map[string][]string{}
	for _, e := range list {
		by[e.Name] = e.Up
	}
	want := map[string][]string{
		"a.md":  {"text/plain"},
		"b.py":  {"text/x-python", "application/x-executable", "text/plain"},
		"c.png": nil,
		"d.txt": nil,
		"e.svg": {"application/xml", "text/plain"},
	}
	for n, w := range want {
		if !slices.Equal(by[n], w) {
			t.Errorf("%s: %v, want %v", n, by[n], w)
		}
	}
}

func TestAFolderReadOnlyInPartIsSaidToBeIncomplete(t *testing.T) {
	d := t.TempDir()
	for _, n := range []string{"a", "b", "c"} {
		_ = os.WriteFile(filepath.Join(d, n), []byte("x"), 0o600)
	}
	cut := fmt.Errorf("readdirent: input/output error")
	defer func(old func(*os.File) ([]os.DirEntry, error)) { readDir = old }(readDir)
	readDir = func(f *os.File) ([]os.DirEntry, error) {
		all, _ := f.ReadDir(-1)
		return all[:2], cut
	}
	list, err := ReadWith(d, LoadTypes(nil), false)
	var p *Partial
	if len(list) != 2 || !errors.As(err, &p) || !errors.Is(err, cut) {
		t.Fatalf("got %d entries, error %v: a cut-short read must say so", len(list), err)
	}
	readDir = func(*os.File) ([]os.DirEntry, error) { return nil, cut }
	if list, err := ReadWith(d, LoadTypes(nil), false); list != nil || err != cut {
		t.Fatal(list, err)
	}
}
