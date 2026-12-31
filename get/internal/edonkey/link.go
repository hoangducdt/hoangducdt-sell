package edonkey

import (
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"unicode"
)

const longestLink = 8192

var filePattern = regexp.MustCompile(`(?i)^ed2k://\|file\|([^|]+)\|([0-9]+)\|([0-9a-f]{32})\|((?:[hp]=[^|\s]+\|)*/(?:\|sources,[^|\s]+\|/)?)$`)

type Link struct {
	Name string
	Size int64
	Hash string
	tail string
}

func Parse(raw string) (Link, bool) {
	if len(raw) > longestLink {
		return Link{}, false
	}
	m := filePattern.FindStringSubmatch(strings.TrimSpace(raw))
	if m == nil {
		return Link{}, false
	}
	name, err := url.PathUnescape(m[1])
	if err != nil || name == "" || name == "." || name == ".." || strings.ContainsAny(name, "/\\|") || strings.ContainsFunc(name, unicode.IsControl) {
		return Link{}, false
	}
	size, err := strconv.ParseInt(m[2], 10, 64)
	if err != nil || size <= 0 || strings.ContainsFunc(m[4], unicode.IsControl) {
		return Link{}, false
	}
	return Link{Name: name, Size: size, Hash: strings.ToLower(m[3]), tail: m[4]}, true
}

func Is(raw string) bool {
	return strings.HasPrefix(strings.ToLower(strings.TrimSpace(raw)), "ed2k:")
}

func (l Link) String() string {
	return "ed2k://|file|" + url.PathEscape(l.Name) + "|" + strconv.FormatInt(l.Size, 10) + "|" + strings.ToUpper(l.Hash) + "|" + l.tail
}
