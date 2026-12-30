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
	if _, err := Preview(ctx, z, "-flag", "", 64); err == nil {
		t.Fatal("expected error on flag-like entry path")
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
