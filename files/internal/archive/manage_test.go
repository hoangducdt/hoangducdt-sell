package archive

import (
	"archive/zip"
	"bytes"
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func TestManageListPreviewExtractEditAndIntegrity(t *testing.T) {
	need(t, "bwrap", "bsdtar", "7z")
	ctx := context.Background()
	dir := t.TempDir()
	f1 := filepath.Join(dir, "hello.txt")
	f2 := filepath.Join(dir, "extra.txt")
	if err := os.WriteFile(f1, []byte("hello archive world"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(f2, []byte("second file"), 0o600); err != nil {
		t.Fatal(err)
	}

	var task Task
	res := task.CreateWithOpts(ctx, []string{f1}, dir, "secret", ".7z", "pw123", CreateOpts{Level: 9, EncryptNames: true})
	if len(res.Failed) != 0 || len(res.Made) != 1 {
		t.Fatalf("create 7z failed: %+v", res)
	}
	arc := res.Made[0].To

	if _, err := (&Book{Path: arc, Password: "wrong"}).List(ctx); err != ErrPassword {
		t.Fatalf("expected ErrPassword for wrong pw on mhe 7z, got %v", err)
	}
	entries, err := (&Book{Path: arc, Password: "pw123"}).List(ctx)
	if err != nil || len(entries) != 1 || entries[0].Path != "hello.txt" || !entries[0].Encrypted {
		t.Fatalf("unexpected entries: %+v err=%v", entries, err)
	}

	data, err := (&Book{Path: arc, Password: "pw123"}).Preview(ctx, "hello.txt", 1024)
	if err != nil || string(data) != "hello archive world" {
		t.Fatalf("preview failed: %q err=%v", string(data), err)
	}

	if err := (&Book{Path: arc, Password: "pw123"}).Test(ctx); err != nil {
		t.Fatalf("integrity test failed: %v", err)
	}
	if err := (&Book{Path: arc, Password: "wrong"}).Test(ctx); err != ErrPassword {
		t.Fatalf("expected ErrPassword on test, got %v", err)
	}

	var plain Task
	pRes := plain.CreateWithOpts(ctx, []string{f1}, dir, "edit", ".zip", "", CreateOpts{Level: 1})
	if len(pRes.Failed) != 0 {
		t.Fatalf("create zip failed: %+v", pRes)
	}
	z := pRes.Made[0].To
	if err := (&Book{Path: z, Password: ""}).Add(ctx, []string{f2}, "", ""); err != nil {
		t.Fatalf("add failed: %v", err)
	}
	if err := (&Book{Path: z, Password: ""}).Rename(ctx, "extra.txt", "renamed.txt"); err != nil {
		t.Fatalf("rename failed: %v", err)
	}
	selDir := filepath.Join(dir, "sel")
	if err := os.MkdirAll(selDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := (&Book{Path: z, Password: ""}).Extract(ctx, []string{"renamed.txt"}, selDir, ""); err != nil {
		t.Fatalf("extract selected failed: %v", err)
	}
	got, err := os.ReadFile(filepath.Join(selDir, "renamed.txt"))
	if err != nil || string(got) != "second file" {
		t.Fatalf("extracted content mismatch: %q err=%v", string(got), err)
	}
	if err := (&Book{Path: z, Password: ""}).Delete(ctx, []string{"renamed.txt"}); err != nil {
		t.Fatalf("delete failed: %v", err)
	}
	after, err := (&Book{Path: z, Password: ""}).List(ctx)
	if err != nil || len(after) != 1 || after[0].Path != "hello.txt" {
		t.Fatalf("unexpected after delete: %+v err=%v", after, err)
	}

	if err := (&Book{Path: z, Password: ""}).Extract(ctx, []string{"../evil"}, selDir, ""); err != ErrOutside {
		t.Fatalf("expected ErrOutside on traversal, got %v", err)
	}

	big := filepath.Join(dir, "big.bin")
	buf := make([]byte, 1200<<10)
	for i := range buf {
		buf[i] = byte((i * 31) % 251)
	}
	if err := os.WriteFile(big, buf, 0o600); err != nil {
		t.Fatal(err)
	}
	var splitTask Task
	sRes := splitTask.CreateWithOpts(ctx, []string{big}, dir, "split", ".7z", "", CreateOpts{Level: 0, SplitMB: 1})
	if len(sRes.Failed) != 0 || len(sRes.Made) != 1 || filepath.Base(sRes.Made[0].To) != "split.7z.001" {
		t.Fatalf("split create failed: %+v", sRes)
	}
	if _, err := os.Stat(filepath.Join(dir, "split.7z.002")); err != nil {
		t.Fatalf("expected second volume split.7z.002: %v", err)
	}
	if err := (&Book{Path: sRes.Made[0].To, Password: ""}).Test(ctx); err != nil {
		t.Fatalf("split integrity test failed: %v", err)
	}
}

func TestManageWildcardAndDashEntries(t *testing.T) {
	need(t, "bwrap", "bsdtar", "7z")
	ctx := context.Background()
	dir := t.TempDir()
	fWild := filepath.Join(dir, "a*.txt")
	fOther := filepath.Join(dir, "ab.txt")
	fDash := filepath.Join(dir, "-readme.txt")
	for p, body := range map[string]string{
		fWild:  "wild content",
		fOther: "keep me",
		fDash:  "dash readme",
	} {
		if err := os.WriteFile(p, []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	var task Task
	res := task.CreateWithOpts(ctx, []string{fWild, fOther, fDash}, dir, "wild", ".7z", "", CreateOpts{Level: 1})
	if len(res.Failed) != 0 || len(res.Made) != 1 {
		t.Fatalf("create failed: %+v", res)
	}
	arc := res.Made[0].To

	entries, err := (&Book{Path: arc, Password: ""}).List(ctx)
	if err != nil {
		t.Fatalf("list failed: %v", err)
	}
	foundDash := false
	for _, e := range entries {
		if e.Path == "-readme.txt" {
			foundDash = true
		}
	}
	if !foundDash {
		t.Fatalf("expected -readme.txt in list, got %+v", entries)
	}
	dashBody, err := (&Book{Path: arc, Password: ""}).Preview(ctx, "-readme.txt", 128)
	if err != nil || string(dashBody) != "dash readme" {
		t.Fatalf("preview -readme.txt failed: %q err=%v", string(dashBody), err)
	}

	selDir := filepath.Join(dir, "sel")
	if err := os.MkdirAll(selDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := (&Book{Path: arc, Password: ""}).Extract(ctx, []string{"a*.txt"}, selDir, ""); err != nil {
		t.Fatalf("extract wildcard entry failed: %v", err)
	}
	if _, err := os.Stat(filepath.Join(selDir, "ab.txt")); err == nil {
		t.Fatal("wildcard matched ab.txt during ExtractSelected")
	}

	if err := (&Book{Path: arc, Password: ""}).Delete(ctx, []string{"a*.txt"}); err != nil {
		t.Fatalf("delete wildcard entry failed: %v", err)
	}
	after, err := (&Book{Path: arc, Password: ""}).List(ctx)
	if err != nil {
		t.Fatalf("list after delete failed: %v", err)
	}
	foundOther := false
	for _, e := range after {
		if e.Path == "ab.txt" {
			foundOther = true
		}
		if e.Path == "a*.txt" {
			t.Fatalf("a*.txt should be deleted: %+v", after)
		}
	}
	if !foundOther {
		t.Fatalf("ab.txt was deleted by wildcard! remaining: %+v", after)
	}
}

func TestManageExtractSelectedNoSilentOverwrite(t *testing.T) {
	need(t, "bwrap", "bsdtar", "7z")
	ctx := context.Background()
	dir := t.TempDir()
	f1 := filepath.Join(dir, "one.txt")
	f2 := filepath.Join(dir, "two.txt")
	if err := os.WriteFile(f1, []byte("from archive 1"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(f2, []byte("from archive 2"), 0o600); err != nil {
		t.Fatal(err)
	}
	var task Task
	res := task.CreateWithOpts(ctx, []string{f1, f2}, dir, "ov", ".zip", "", CreateOpts{Level: 1})
	if len(res.Failed) != 0 {
		t.Fatalf("create failed: %+v", res)
	}
	arc := res.Made[0].To

	dest := filepath.Join(dir, "dest")
	if err := os.MkdirAll(dest, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dest, "two.txt"), []byte("user original"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := (&Book{Path: arc, Password: ""}).Extract(ctx, []string{"one.txt", "two.txt"}, dest, ""); err == nil {
		t.Fatal("expected conflict error instead of silently overwriting two.txt")
	}
	got, err := os.ReadFile(filepath.Join(dest, "two.txt"))
	if err != nil || string(got) != "user original" {
		t.Fatalf("user file was overwritten: %q err=%v", string(got), err)
	}
	if _, err := os.Stat(filepath.Join(dest, "one.txt")); err == nil {
		t.Fatal("partial extraction left one.txt behind after conflict")
	}

	if err := (&Book{Path: arc, Password: ""}).Extract(ctx, []string{"one.txt", "two.txt"}, dest, "skip"); err != nil {
		t.Fatalf("skip mode failed: %v", err)
	}
	if got, _ := os.ReadFile(filepath.Join(dest, "two.txt")); string(got) != "user original" {
		t.Fatalf("skip mode modified existing file: %q", string(got))
	}
	if got, _ := os.ReadFile(filepath.Join(dest, "one.txt")); string(got) != "from archive 1" {
		t.Fatalf("skip mode missed non-conflicting one.txt: %q", string(got))
	}

	if err := (&Book{Path: arc, Password: ""}).Extract(ctx, []string{"two.txt"}, dest, "rename"); err != nil {
		t.Fatalf("rename mode failed: %v", err)
	}
	if got, _ := os.ReadFile(filepath.Join(dest, "two (2).txt")); string(got) != "from archive 2" {
		t.Fatalf("rename mode did not create two (2).txt: %q", string(got))
	}

	if err := (&Book{Path: arc, Password: ""}).Extract(ctx, []string{"two.txt"}, dest, "overwrite"); err != nil {
		t.Fatalf("overwrite mode failed: %v", err)
	}
	if got, _ := os.ReadFile(filepath.Join(dest, "two.txt")); string(got) != "from archive 2" {
		t.Fatalf("overwrite mode did not replace two.txt: %q", string(got))
	}

	dirDest := filepath.Join(dir, "dirdest")
	if err := os.MkdirAll(filepath.Join(dirDest, "two.txt"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := (&Book{Path: arc, Password: ""}).Extract(ctx, []string{"one.txt", "two.txt"}, dirDest, "overwrite"); err != ErrExists {
		t.Fatalf("expected ErrExists when dest is a directory, got %v", err)
	}
	if _, err := os.Stat(filepath.Join(dirDest, "one.txt")); err == nil {
		t.Fatal("partial extraction left one.txt behind when two.txt collided with dir")
	}
}

func TestManagePreviewStopsEarlyOnLargeEntry(t *testing.T) {
	need(t, "bwrap", "bsdtar", "7z")
	ctx := context.Background()
	dir := t.TempDir()
	huge := filepath.Join(dir, "huge.bin")
	buf := make([]byte, 16<<20)
	copy(buf, []byte("HEADER-1234"))
	if err := os.WriteFile(huge, buf, 0o600); err != nil {
		t.Fatal(err)
	}
	var task Task
	res := task.CreateWithOpts(ctx, []string{huge}, dir, "huge", ".7z", "", CreateOpts{Level: 1})
	if len(res.Failed) != 0 {
		t.Fatalf("create huge failed: %+v", res)
	}
	data, err := (&Book{Path: res.Made[0].To, Password: ""}).Preview(ctx, "huge.bin", 512)
	if err != nil {
		t.Fatalf("preview huge failed: %v", err)
	}
	if len(data) != 512 || string(data[:11]) != "HEADER-1234" {
		t.Fatalf("unexpected preview len=%d prefix=%q", len(data), string(data[:11]))
	}
}

func inBook(t *testing.T, b *Book) string {
	t.Helper()
	list, err := b.List(t.Context())
	if err != nil {
		t.Fatalf("list %s: %v", b.Path, err)
	}
	var out []string
	for _, e := range list {
		if !e.Dir {
			out = append(out, e.Path)
		}
	}
	slices.Sort(out)
	return strings.Join(out, "|")
}

func put1(t *testing.T, p, text string) string {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(text), 0o600); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestBookEveryKind(t *testing.T) {
	need(t, "bwrap", "bsdtar", "7z")
	for _, kind := range []struct{ ext, password string }{{".tar", ""}, {".tar.gz", ""}, {".tar.xz", ""}, {".tar.zst", ""}, {".tar.bz2", ""}, {".zip", ""}, {".zip", "mk"}, {".7z", ""}, {".7z", "mk"}} {
		t.Run(kind.ext+kind.password, func(t *testing.T) {
			t.Parallel()
			ctx, dir := t.Context(), t.TempDir()
			put1(t, filepath.Join(dir, "Ảnh cưới", "nhỏ", "a.txt"), "một")
			put1(t, filepath.Join(dir, "Ảnh cưới", "@b*.txt"), "hai")
			more := put1(t, filepath.Join(dir, "khác", "a.txt"), "mới")
			res := (&Task{}).CreateWithOpts(ctx, []string{filepath.Join(dir, "Ảnh cưới")}, dir, "gói", kind.ext, kind.password, CreateOpts{Level: 9, EncryptNames: true})
			if len(res.Made) != 1 || len(res.Failed) != 0 {
				t.Fatalf("create: %+v", res)
			}
			b := &Book{Path: res.Made[0].To, Password: kind.password}
			want := func(step, list string) {
				t.Helper()
				if got := inBook(t, b); got != list {
					t.Fatalf("%s: got %q want %q", step, got, list)
				}
				if err := b.Test(ctx); err != nil {
					t.Fatalf("%s: broken after: %v", step, err)
				}
			}
			want("made", "Ảnh cưới/@b*.txt|Ảnh cưới/nhỏ/a.txt")
			if data, err := b.Preview(ctx, "Ảnh cưới/@b*.txt", 0); err != nil || string(data) != "hai" {
				t.Fatalf("preview: %q %v", data, err)
			}
			if err := b.Add(ctx, []string{more}, "Ảnh cưới/nhỏ", ""); err != ErrExists {
				t.Fatalf("add over an entry: %v", err)
			}
			if err := b.Add(ctx, []string{more}, "Ảnh cưới/nhỏ", "overwrite"); err != nil {
				t.Fatalf("add: %v", err)
			}
			if err := b.Add(ctx, []string{more}, "", ""); err != nil {
				t.Fatalf("add at top: %v", err)
			}
			want("added", "a.txt|Ảnh cưới/@b*.txt|Ảnh cưới/nhỏ/a.txt")
			if data, err := b.Preview(ctx, "Ảnh cưới/nhỏ/a.txt", 0); err != nil || string(data) != "mới" {
				t.Fatalf("replaced: %q %v", data, err)
			}
			if err := b.Rename(ctx, "a.txt", "Ảnh cưới/nhỏ"); err != ErrExists {
				t.Fatalf("rename over a folder: %v", err)
			}
			if err := b.Rename(ctx, "Ảnh cưới/nhỏ", "Ảnh cưới/to"); err != nil {
				t.Fatalf("rename a folder: %v", err)
			}
			want("renamed", "a.txt|Ảnh cưới/@b*.txt|Ảnh cưới/to/a.txt")
			out := filepath.Join(dir, "ra")
			_ = os.Mkdir(out, 0o700)
			if err := b.Extract(ctx, []string{"Ảnh cưới/to"}, out, ""); err != nil {
				t.Fatalf("extract a folder: %v", err)
			}
			if got, err := os.ReadFile(filepath.Join(out, "Ảnh cưới", "to", "a.txt")); err != nil || string(got) != "mới" {
				t.Fatalf("extracted: %q %v", got, err)
			}
			if _, err := os.Stat(filepath.Join(out, "a.txt")); err == nil {
				t.Fatal("an entry nobody chose came out")
			}
			at, err := b.Unwrap(ctx, []string{"Ảnh cưới/@b*.txt"}, filepath.Join(dir, "mở"))
			if err != nil || len(at) != 1 {
				t.Fatalf("open: %v %v", at, err)
			}
			if got, err := os.ReadFile(at[0]); err != nil || string(got) != "hai" {
				t.Fatalf("open: %q %v", got, err)
			}
			if err := b.Delete(ctx, []string{"Ảnh cưới/@b*.txt", "Ảnh cưới/to"}); err != nil {
				t.Fatalf("delete: %v", err)
			}
			want("deleted", "a.txt")
			if left, _ := filepath.Glob(filepath.Join(dir, ".*")); len(left) != 0 {
				t.Fatalf("left behind: %v", left)
			}
		})
	}
}

func TestBookFailuresKeepTheArchive(t *testing.T) {
	need(t, "bwrap", "bsdtar", "7z")
	ctx, dir := t.Context(), t.TempDir()
	f := put1(t, filepath.Join(dir, "a.txt"), "một")
	res := (&Task{}).CreateWithOpts(ctx, []string{f}, dir, "kín", ".7z", "mk", CreateOpts{Level: 5, EncryptNames: true})
	at := res.Made[0].To
	before, _ := os.ReadFile(at)
	if err := (&Book{Path: at, Password: "sai"}).Delete(ctx, []string{"a.txt"}); err != ErrPassword {
		t.Fatalf("wrong password: %v", err)
	}
	if err := (&Book{Path: at, Password: "sai"}).Add(ctx, []string{f}, "x", "overwrite"); err == nil {
		t.Fatal("added with a wrong password")
	}
	gone, stop := context.WithCancel(ctx)
	stop()
	if err := (&Book{Path: at, Password: "mk"}).Rename(gone, "a.txt", "b.txt"); ErrCode(err) != "cancelled" {
		t.Fatalf("cancelled: %v", err)
	}
	if after, _ := os.ReadFile(at); !bytes.Equal(before, after) {
		t.Fatal("the archive changed")
	}
	again := (&Task{}).CreateWithOpts(ctx, []string{f}, dir, "kín", ".7z", "mk", CreateOpts{Level: 5})
	if len(again.Made) != 1 || filepath.Base(again.Made[0].To) != "kín (2).7z" {
		t.Fatalf("a taken name: %+v", again)
	}
	cut := filepath.Join(dir, "cụt.tar.gz")
	whole := (&Task{}).Create(ctx, []string{f}, dir, "tốt", ".tar.gz", "")
	raw, _ := os.ReadFile(whole.Made[0].To)
	put1(t, cut, string(raw[:len(raw)/2]))
	if err := (&Book{Path: cut}).Test(ctx); err != ErrBroken {
		t.Fatalf("a cut archive: %v", err)
	}
	if left, _ := filepath.Glob(filepath.Join(dir, ".*")); len(left) != 0 {
		t.Fatalf("left behind: %v", left)
	}
}

func TestBookLoneFile(t *testing.T) {
	need(t, "bwrap", "bsdtar", "7z")
	ctx, dir := t.Context(), t.TempDir()
	f := put1(t, filepath.Join(dir, "a.txt"), "một")
	if out, err := exec.Command("zstd", "-q", f).CombinedOutput(); err != nil {
		t.Skip(string(out))
	}
	b := &Book{Path: f + ".zst"}
	if got := inBook(t, b); got != "a.txt" {
		t.Fatalf("list: %q", got)
	}
	if data, err := b.Preview(ctx, "a.txt", 0); err != nil || string(data) != "một" {
		t.Fatalf("preview: %q %v", data, err)
	}
	if err := b.Test(ctx); err != nil {
		t.Fatal(err)
	}
	if err := b.Extract(ctx, []string{"a.txt"}, dir, ""); err != ErrExists {
		t.Fatalf("over the user's file: %v", err)
	}
	if err := b.Extract(ctx, []string{"a.txt"}, dir, "rename"); err != nil {
		t.Fatal(err)
	}
	if got, _ := os.ReadFile(filepath.Join(dir, "a (2).txt")); string(got) != "một" {
		t.Fatalf("extracted: %q", got)
	}
	if err := b.Delete(ctx, []string{"a.txt"}); err != ErrFormat {
		t.Fatalf("delete: %v", err)
	}
}

func TestBookNote(t *testing.T) {
	need(t, "bwrap", "bsdtar", "7z")
	need(t, "7z")
	at := filepath.Join(t.TempDir(), "n.zip")
	f, err := os.Create(at)
	if err != nil {
		t.Fatal(err)
	}
	note := "Dòng một\n}\n\n----------\nPath = giả\ndòng cuối"
	z := zip.NewWriter(f)
	if _, err := z.Create("a.txt"); err != nil {
		t.Fatal(err)
	}
	if err := z.SetComment(note); err != nil {
		t.Fatal(err)
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	f.Close()
	b := &Book{Path: at}
	if got := b.Note(context.Background()); got != note {
		t.Fatalf("%q", got)
	}
	got, err := b.List(context.Background())
	if err != nil || len(got) != 1 || got[0].Path != "a.txt" {
		t.Fatalf("%v %v", got, err)
	}
}

func TestADiscImageHasNoNoteOfItsOwn(t *testing.T) {
	need(t, "bwrap", "bsdtar", "7z")
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "a.txt"), []byte("a"), 0o600); err != nil {
		t.Fatal(err)
	}
	at := filepath.Join(dir, "d.iso")
	if out, err := exec.Command("bsdtar", "--format", "iso9660", "-cf", at, "-C", dir, "a.txt").CombinedOutput(); err != nil {
		t.Skipf("%s", out)
	}
	if got := (&Book{Path: at}).Note(context.Background()); got != "" {
		t.Fatalf("%q", got)
	}
}

func TestLockedArchiveWithoutPasswordAsksForIt(t *testing.T) {
	need(t, "bwrap", "bsdtar", "7z")
	ctx := context.Background()
	for _, kind := range []struct {
		name, ext string
		names     bool
	}{{"zip", ".zip", false}, {"7z", ".7z", false}, {"7z with hidden names", ".7z", true}} {
		t.Run(kind.name, func(t *testing.T) {
			dir := t.TempDir()
			f := filepath.Join(dir, "a.txt")
			if err := os.WriteFile(f, []byte("một"), 0o600); err != nil {
				t.Fatal(err)
			}
			res := (&Task{}).CreateWithOpts(ctx, []string{f}, dir, "khoá", kind.ext, "mk", CreateOpts{Level: 5, EncryptNames: kind.names})
			if len(res.Failed) != 0 || len(res.Made) != 1 {
				t.Fatalf("create: %+v", res)
			}
			out := filepath.Join(dir, "ra")
			if err := os.Mkdir(out, 0o755); err != nil {
				t.Fatal(err)
			}
			at := res.Made[0].To
			for _, password := range []string{"", "sai"} {
				b := &Book{Path: at, Password: password}
				_, previewed := b.Preview(ctx, "a.txt", 64)
				_, unwrapped := b.Unwrap(ctx, []string{"a.txt"}, out)
				whole := (&Task{}).Extract(ctx, at, out, password)
				for op, err := range map[string]error{"test": b.Test(ctx), "preview": previewed, "open": unwrapped, "extract some": b.Extract(ctx, []string{"a.txt"}, out, "")} {
					if err != ErrPassword {
						t.Errorf("%s with password %q: %v", op, password, err)
					}
				}
				if len(whole.Failed) != 1 || whole.Failed[0].Code != "password" {
					t.Errorf("whole archive with password %q: %+v", password, whole)
				}
				if left, err := os.ReadDir(out); err != nil || len(left) != 0 {
					t.Errorf("left behind with password %q: %v %v", password, left, err)
				}
			}
			if err := (&Book{Path: at, Password: "mk"}).Extract(ctx, []string{"a.txt"}, out, ""); err != nil {
				t.Errorf("right password: %v", err)
			}
		})
	}
}
