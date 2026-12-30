package torrent

import (
	"errors"
	"strings"

	"sell-get/internal/fetch"
)

var ErrPath = errors.New("path")

type Entry struct {
	Path string `json:"path"`
	Size int64  `json:"size"`
	Pad  bool   `json:"pad,omitempty"`
	Link bool   `json:"link,omitempty"`
}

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
		if !ok || seen[strings.ToLower(clean)] {
			return nil, ErrPath
		}
		seen[strings.ToLower(clean)] = true
		if clean != f.Path {
			renames[i] = clean
		}
	}
	return renames, nil
}
