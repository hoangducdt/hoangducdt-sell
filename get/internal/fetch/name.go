package fetch

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"mime"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"unicode"
	"unicode/utf8"
	"unsafe"
)

const longestName = 200

func CleanName(raw string) string {
	raw = strings.ToValidUTF8(raw, "")
	raw = strings.ReplaceAll(raw, "\\", "/")
	if i := strings.LastIndexByte(raw, '/'); i >= 0 {
		raw = raw[i+1:]
	}
	raw = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || unicode.Is(unicode.Cf, r) || r == '\u2028' || r == '\u2029' {
			return -1
		}
		return r
	}, raw)
	raw = strings.TrimSpace(strings.TrimLeft(strings.TrimSpace(raw), ". "))
	if len(raw) > longestName {
		ext := filepath.Ext(raw)
		if len(ext) > 20 {
			ext = ""
		}
		stem := raw[:longestName-len(ext)]
		for !utf8.ValidString(stem) {
			stem = stem[:len(stem)-1]
		}
		raw = stem + ext
	}
	return raw
}

func NameFor(disposition, link string) string {
	if disposition != "" {
		if _, p, err := mime.ParseMediaType(disposition); err == nil {
			if n := CleanName(p["filename"]); n != "" {
				return n
			}
		}
	}
	if u, err := url.Parse(link); err == nil {
		if n := CleanName(u.Path); n != "" {
			return n
		}
	}
	return "download"
}

func numbered(name string, i int) string {
	if i == 0 {
		return name
	}
	ext := filepath.Ext(name)
	stem := strings.TrimSuffix(name, ext)
	if inner := filepath.Ext(stem); inner == ".tar" {
		ext, stem = inner+ext, strings.TrimSuffix(stem, inner)
	}
	return fmt.Sprintf("%s (%d)%s", stem, i, ext)
}

func reserve(dir, name string) (*os.File, error) {
	for i := 0; i < 10000; i++ {
		f, err := os.OpenFile(filepath.Join(dir, numbered(name, i)), os.O_CREATE|os.O_EXCL|os.O_RDWR, 0o666)
		if !errors.Is(err, fs.ErrExist) {
			return f, err
		}
	}
	return nil, fs.ErrExist
}

const noReplace = 1

var renameat2 = map[string]uintptr{"amd64": 316, "arm64": 276}[runtime.GOARCH]

func renameNew(from, to string) error {
	if renameat2 == 0 {
		return linkNew(from, to)
	}
	a, err := syscall.BytePtrFromString(from)
	if err != nil {
		return err
	}
	b, err := syscall.BytePtrFromString(to)
	if err != nil {
		return err
	}
	const here = ^uintptr(99)
	_, _, code := syscall.Syscall6(renameat2, here, uintptr(unsafe.Pointer(a)), here, uintptr(unsafe.Pointer(b)), noReplace, 0)
	switch code {
	case 0:
		return nil
	case syscall.EINVAL, syscall.ENOSYS, syscall.EOPNOTSUPP:
		return linkNew(from, to)
	}
	return &os.LinkError{Op: "rename", Old: from, New: to, Err: code}
}

func linkNew(from, to string) error {
	err := os.Link(from, to)
	if err == nil {
		return os.Remove(from)
	}
	if errors.Is(err, fs.ErrExist) {
		return err
	}
	return copyNew(from, to)
}

func still(path string, own os.FileInfo) bool {
	there, err := os.Lstat(path)
	return err == nil && own != nil && os.SameFile(own, there)
}

var pour = io.Copy

func copyNew(from, to string) error {
	in, err := os.OpenFile(from, os.O_RDONLY|syscall.O_NOFOLLOW, 0)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(to, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o666)
	if err != nil {
		return err
	}
	own, err := out.Stat()
	if err == nil {
		_, err = pour(out, in)
	}
	if err == nil {
		err = out.Sync()
	}
	if e := out.Close(); err == nil {
		err = e
	}
	if err != nil {
		if still(to, own) {
			os.Remove(to)
		}
		return err
	}
	if !still(to, own) {
		return &os.LinkError{Op: "copy", Old: from, New: to, Err: fs.ErrExist}
	}
	if source, err := in.Stat(); err == nil && still(from, source) {
		return os.Remove(from)
	}
	return nil
}

func Place(part, dir, name string) (string, error) { return place(part, dir, name) }

func Short(s string, most int) string {
	for len(s) > most {
		_, n := utf8.DecodeLastRuneInString(s)
		s = s[:len(s)-n]
	}
	return s
}

func place(part, dir, name string) (string, error) {
	for i := 0; i < 10000; i++ {
		to := numbered(name, i)
		err := renameNew(part, filepath.Join(dir, to))
		if errors.Is(err, fs.ErrExist) {
			continue
		}
		if err != nil {
			return "", err
		}
		if d, err := os.Open(dir); err == nil {
			d.Sync()
			d.Close()
		}
		return to, nil
	}
	return "", fs.ErrExist
}
