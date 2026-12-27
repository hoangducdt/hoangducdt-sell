package vault

import (
	"bytes"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"net/http"
	"strings"
	"unicode/utf8"
)

const previewLen = 100

func Preview(b []byte) string {
	s := strings.Join(strings.Fields(strings.ToValidUTF8(string(b), "\uFFFD")), " ")
	n := 0
	for i := range s {
		if n == previewLen {
			return s[:i] + "…"
		}
		n++
	}
	return s
}

func isText(b []byte, whole bool) bool {
	if bytes.IndexByte(b, 0) >= 0 {
		return false
	}
	for cut := 0; cut < utf8.UTFMax && cut <= len(b); cut++ {
		if utf8.Valid(b[:len(b)-cut]) {
			return true
		}
		if whole {
			return false
		}
	}
	return false
}

func describe(first []byte, size int64) Meta {
	m := Meta{Size: size}
	kind := http.DetectContentType(first)
	if strings.HasPrefix(kind, "image/") {
		m.Mime = kind
		if c, _, err := image.DecodeConfig(bytes.NewReader(first)); err == nil {
			m.Width, m.Height = c.Width, c.Height
		}
		return m
	}
	if isText(first, int64(len(first)) == size) {
		m.Mime = "text/plain"
		text := bytes.TrimSpace(first)
		m.Preview = Preview(text[:min(len(text), 64<<10)])
		return m
	}
	m.Mime = "application/octet-stream"
	return m
}
