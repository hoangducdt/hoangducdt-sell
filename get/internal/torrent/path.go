package torrent

import (
	"errors"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"

	"sell-get/internal/fetch"
)

var ErrPath = errors.New("path")

type Entry = fetch.TorrentFile

func Clean(path string) (string, bool) {
	if path == "" || strings.HasPrefix(path, "/") {
		return "", false
	}
	parts := strings.Split(path, "/")
	for i, part := range parts {
		if part == "" || part == "." || part == ".." || strings.ContainsRune(part, '\\') {
			return "", false
		}
		clean := fetch.CleanName(part)
		if clean == "" {
			return "", false
		}
		parts[i] = clean
	}
	return strings.Join(parts, "/"), true
}

func Plan(files []Entry) (map[int]string, error) {
	renames := map[int]string{}
	seen := map[string]bool{}
	for i, f := range files {
		if f.Pad {
			continue
		}
		if f.Link {
			return nil, ErrPath
		}
		clean, ok := Clean(f.Path)
		if !ok {
			return nil, ErrPath
		}
		dir, base := path.Split(clean)
		for n := 1; seen[strings.ToLower(clean)]; n++ {
			clean = dir + numberedName(base, n)
		}
		seen[strings.ToLower(clean)] = true
		if clean != f.Path {
			renames[i] = clean
		}
	}
	return renames, nil
}

func numberedName(base string, n int) string {
	ext := path.Ext(base)
	stem := strings.TrimSuffix(base, ext)
	if stem == "" {
		stem, ext = base, ""
	}
	return stem + " (" + strconv.Itoa(n) + ")" + ext
}

func Free(dir, name string) string {
	taken := func(n string) bool {
		_, err := os.Lstat(filepath.Join(dir, n))
		return err == nil
	}
	if !taken(name) {
		return name
	}
	for n := 1; ; n++ {
		if c := numberedName(name, n); !taken(c) {
			return c
		}
	}
}

func rootOf(p string) string {
	root, _, _ := strings.Cut(p, "/")
	return root
}

func Place(dir string, files []Entry, renames map[int]string) (string, map[int]string) {
	moved := map[string]string{}
	first := ""
	for i, f := range files {
		if f.Pad {
			continue
		}
		p := f.Path
		if r, ok := renames[i]; ok {
			p = r
		}
		root := rootOf(p)
		to, ok := moved[root]
		if !ok {
			to = Free(dir, root)
			moved[root] = to
		}
		if first == "" {
			first = to
		}
		if to != root {
			renames[i] = to + strings.TrimPrefix(p, root)
		}
	}
	return first, renames
}
