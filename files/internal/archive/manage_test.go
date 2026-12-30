package archive

import (
	"context"
	"os"
	"path/filepath"
	"testing"
)

func TestManageListPreviewExtractEditAndIntegrity(t *testing.T) {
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

	if _, err := List(ctx, arc, "wrong"); err != ErrPassword {
		t.Fatalf("expected ErrPassword for wrong pw on mhe 7z, got %v", err)
	}
	entries, err := List(ctx, arc, "pw123")
	if err != nil || len(entries) != 1 || entries[0].Path != "hello.txt" || !entries[0].Encrypted {
		t.Fatalf("unexpected entries: %+v err=%v", entries, err)
	}

	data, err := Preview(ctx, arc, "hello.txt", "pw123", 1024)
	if err != nil || string(data) != "hello archive world" {
		t.Fatalf("preview failed: %q err=%v", string(data), err)
	}

	if err := Test(ctx, arc, "pw123"); err != nil {
		t.Fatalf("integrity test failed: %v", err)
	}
	if err := Test(ctx, arc, "wrong"); err != ErrPassword {
		t.Fatalf("expected ErrPassword on test, got %v", err)
	}

	var plain Task
	pRes := plain.CreateWithOpts(ctx, []string{f1}, dir, "edit", ".zip", "", CreateOpts{Level: 1})
	if len(pRes.Failed) != 0 {
		t.Fatalf("create zip failed: %+v", pRes)
	}
	z := pRes.Made[0].To
	if err := Add(ctx, z, []string{f2}, ""); err != nil {
		t.Fatalf("add failed: %v", err)
	}
	if err := Rename(ctx, z, "extra.txt", "renamed.txt", ""); err != nil {
		t.Fatalf("rename failed: %v", err)
	}
	selDir := filepath.Join(dir, "sel")
	if err := os.MkdirAll(selDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := ExtractSelected(ctx, z, []string{"renamed.txt"}, selDir, ""); err != nil {
		t.Fatalf("extract selected failed: %v", err)
	}
	got, err := os.ReadFile(filepath.Join(selDir, "renamed.txt"))
	if err != nil || string(got) != "second file" {
		t.Fatalf("extracted content mismatch: %q err=%v", string(got), err)
	}
	if err := Delete(ctx, z, []string{"renamed.txt"}, ""); err != nil {
		t.Fatalf("delete failed: %v", err)
	}
	after, err := List(ctx, z, "")
	if err != nil || len(after) != 1 || after[0].Path != "hello.txt" {
		t.Fatalf("unexpected after delete: %+v err=%v", after, err)
	}

	if err := ExtractSelected(ctx, z, []string{"../evil"}, selDir, ""); err != ErrOutside {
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
	if err := Test(ctx, sRes.Made[0].To, ""); err != nil {
		t.Fatalf("split integrity test failed: %v", err)
	}
}

func TestManageWildcardAndDashEntries(t *testing.T) {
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

	entries, err := List(ctx, arc, "")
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
	dashBody, err := Preview(ctx, arc, "-readme.txt", "", 128)
	if err != nil || string(dashBody) != "dash readme" {
		t.Fatalf("preview -readme.txt failed: %q err=%v", string(dashBody), err)
	}

	selDir := filepath.Join(dir, "sel")
	if err := os.MkdirAll(selDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := ExtractSelected(ctx, arc, []string{"a*.txt"}, selDir, ""); err != nil {
		t.Fatalf("extract wildcard entry failed: %v", err)
	}
	if _, err := os.Stat(filepath.Join(selDir, "ab.txt")); err == nil {
		t.Fatal("wildcard matched ab.txt during ExtractSelected")
	}

	if err := Delete(ctx, arc, []string{"a*.txt"}, ""); err != nil {
		t.Fatalf("delete wildcard entry failed: %v", err)
	}
	after, err := List(ctx, arc, "")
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
	if err := ExtractSelected(ctx, arc, []string{"one.txt", "two.txt"}, dest, ""); err == nil {
		t.Fatal("expected conflict error instead of silently overwriting two.txt")
	}
	got, err := os.ReadFile(filepath.Join(dest, "two.txt"))
	if err != nil || string(got) != "user original" {
		t.Fatalf("user file was overwritten: %q err=%v", string(got), err)
	}
	if _, err := os.Stat(filepath.Join(dest, "one.txt")); err == nil {
		t.Fatal("partial extraction left one.txt behind after conflict")
	}

	if err := ExtractSelectedWithMode(ctx, arc, []string{"one.txt", "two.txt"}, dest, "", "skip"); err != nil {
		t.Fatalf("skip mode failed: %v", err)
	}
	if got, _ := os.ReadFile(filepath.Join(dest, "two.txt")); string(got) != "user original" {
		t.Fatalf("skip mode modified existing file: %q", string(got))
	}
	if got, _ := os.ReadFile(filepath.Join(dest, "one.txt")); string(got) != "from archive 1" {
		t.Fatalf("skip mode missed non-conflicting one.txt: %q", string(got))
	}

	if err := ExtractSelectedWithMode(ctx, arc, []string{"two.txt"}, dest, "", "rename"); err != nil {
		t.Fatalf("rename mode failed: %v", err)
	}
	if got, _ := os.ReadFile(filepath.Join(dest, "two (2).txt")); string(got) != "from archive 2" {
		t.Fatalf("rename mode did not create two (2).txt: %q", string(got))
	}

	if err := ExtractSelectedWithMode(ctx, arc, []string{"two.txt"}, dest, "", "overwrite"); err != nil {
		t.Fatalf("overwrite mode failed: %v", err)
	}
	if got, _ := os.ReadFile(filepath.Join(dest, "two.txt")); string(got) != "from archive 2" {
		t.Fatalf("overwrite mode did not replace two.txt: %q", string(got))
	}

	dirDest := filepath.Join(dir, "dirdest")
	if err := os.MkdirAll(filepath.Join(dirDest, "two.txt"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := ExtractSelectedWithMode(ctx, arc, []string{"one.txt", "two.txt"}, dirDest, "", "overwrite"); err != ErrExists {
		t.Fatalf("expected ErrExists when dest is a directory, got %v", err)
	}
	if _, err := os.Stat(filepath.Join(dirDest, "one.txt")); err == nil {
		t.Fatal("partial extraction left one.txt behind when two.txt collided with dir")
	}
}

func TestManagePreviewStopsEarlyOnLargeEntry(t *testing.T) {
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
	data, err := Preview(ctx, res.Made[0].To, "huge.bin", "", 512)
	if err != nil {
		t.Fatalf("preview huge failed: %v", err)
	}
	if len(data) != 512 || string(data[:11]) != "HEADER-1234" {
		t.Fatalf("unexpected preview len=%d prefix=%q", len(data), string(data[:11]))
	}
}
