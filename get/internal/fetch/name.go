package fetch

import (
	"errors"
	"fmt"
	"io/fs"
	"mime"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"unicode"
	"unicode/utf8"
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

func place(part, dir, name string) (string, error) {
	f, err := reserve(dir, name)
	if err != nil {
		return "", err
	}
	f.Close()
	if err := os.Rename(part, f.Name()); err != nil {
		os.Remove(f.Name())
		return "", err
	}
	if d, err := os.Open(dir); err == nil {
		d.Sync()
		d.Close()
	}
	return filepath.Base(f.Name()), nil
}
