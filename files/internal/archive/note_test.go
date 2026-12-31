package archive

import (
	"archive/tar"
	"archive/zip"
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func zipWithNote(t *testing.T, path, note string) {
	t.Helper()
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	w := zip.NewWriter(f)
	for _, name := range []string{"a.txt", "thư mục/b.txt"} {
		part, err := w.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		io.WriteString(part, strings.Repeat(name, 50))
	}
	if note != "" {
		w.SetComment(note)
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	f.Close()
}

func TestTheNoteOfAZipIsWrittenAndTheFilesStayAsTheyWere(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "gói.zip")
	zipWithNote(t, path, "ghi chú cũ")
	os.Chmod(path, 0o640)
	for _, note := range []string{"ghi chú mới\nhai dòng", "", strings.Repeat("x", 300)} {
		if err := (&Book{Path: path}).SetNote(context.Background(), note); err != nil {
			t.Fatal(err)
		}
		r, err := zip.OpenReader(path)
		if err != nil {
			t.Fatal(err)
		}
		if r.Comment != note || len(r.File) != 2 {
			t.Fatalf("note %q, %d files", r.Comment, len(r.File))
		}
		for _, f := range r.File {
			in, err := f.Open()
			if err != nil {
				t.Fatal(err)
			}
			data, err := io.ReadAll(in)
			in.Close()
			if err != nil || string(data) != strings.Repeat(f.Name, 50) {
				t.Fatalf("%s: %v", f.Name, err)
			}
		}
		r.Close()
	}
	if st, _ := os.Stat(path); st.Mode().Perm() != 0o640 {
		t.Fatal(st.Mode())
	}
	if left, _ := os.ReadDir(dir); len(left) != 1 {
		t.Fatal("work files were left behind", left)
	}
	if err := (&Book{Path: path}).SetNote(context.Background(), strings.Repeat("x", 70000)); err == nil {
		t.Fatal("a note longer than a zip can hold")
	}
	seven := filepath.Join(dir, "a.7z")
	os.WriteFile(seven, []byte("7z"), 0o644)
	if err := (&Book{Path: seven}).SetNote(context.Background(), "x"); !errors.Is(err, ErrFormat) {
		t.Fatalf("only a zip has a note: %v", err)
	}
	broken := filepath.Join(dir, "hỏng.zip")
	os.WriteFile(broken, []byte("không phải zip"), 0o644)
	if err := (&Book{Path: broken}).SetNote(context.Background(), "x"); !errors.Is(err, ErrFormat) {
		t.Fatalf("got %v", err)
	}
}

func TestEntriesTellWhenTheyChangedAndWhoMayUseThem(t *testing.T) {
	got := parseSlt([]byte("Path = a.txt\nSize = 10\nPacked Size = 4\nModified = 2024-05-01 10:20:30.1234567\nAttributes = A -rw-r--r--\n\nPath = d\nFolder = +\nModified = 2023-01-02 03:04:05\nAttributes = D drwxr-xr-x\n\nPath = w.txt\nAttributes = A\n"))
	if len(got) != 3 || got[0].Modified != "2024-05-01 10:20" || got[0].Mode != "-rw-r--r--" || got[1].Mode != "drwxr-xr-x" || got[2].Mode != "" || got[2].Modified != "" {
		t.Fatalf("%+v", got)
	}
	need(t, "bwrap", "bsdtar")
	dir := t.TempDir()
	path := filepath.Join(dir, "a.tar")
	f, _ := os.Create(path)
	w := tar.NewWriter(f)
	when := time.Date(2022, 3, 4, 5, 6, 0, 0, time.Local)
	w.WriteHeader(&tar.Header{Name: "x.sh", Mode: 0o755, Size: 2, ModTime: when, Typeflag: tar.TypeReg})
	w.Write([]byte("hi"))
	w.Close()
	f.Close()
	list, err := (&Book{Path: path}).List(context.Background())
	if err != nil || len(list) != 1 || list[0].Mode != "-rwxr-xr-x" || list[0].Modified != "2022-03-04 05:06" {
		t.Fatalf("%+v %v", list, err)
	}
}
