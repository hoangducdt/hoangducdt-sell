package gdrive

import (
	"crypto/md5"
	"encoding/hex"
	"errors"
	"hash"
	"path"
	"strings"
	"unicode/utf8"

	"sell-onedrive/internal/names"
	"sell-onedrive/internal/remote"
)

func linkPage(id string) []byte {
	u := "https://drive.google.com/open?id=" + id
	return []byte(`<!doctype html><meta charset="utf-8"><title>Google Drive</title><meta http-equiv="refresh" content="0;url=` + u + `"><a href="` + u + `">Google Drive</a>` + "\n")
}

func linkExt(mime string) string {
	switch strings.TrimPrefix(mime, mimePrefix) {
	case "document":
		return ".gdoc.html"
	case "spreadsheet":
		return ".gsheet.html"
	case "presentation":
		return ".gslides.html"
	case "form":
		return ".gform.html"
	}
	return ".glink.html"
}

type md5Hash struct{ hash.Hash }

func newMD5() md5Hash { return md5Hash{md5.New()} }

func (h md5Hash) Text() string { return hex.EncodeToString(h.Sum(nil)) }

func hashOf(b []byte) string {
	h := newMD5()
	_, _ = h.Write(b)
	return h.Text()
}

type rules struct{}

var _ remote.Names = rules{}

func (rules) Check(name string) error {
	why := ""
	switch {
	case name == "" || name == "." || name == "..":
		why = "empty"
	case !utf8.ValidString(name):
		why = "not UTF-8"
	case len(name) > maxName:
		why = "longer than 255 bytes"
	case strings.ContainsAny(name, "/\x00"):
		why = "contains a slash"
	default:
		return nil
	}
	return errors.Join(names.ErrInvalid, errors.New(why))
}

func (rules) Same(a, b string) bool { return a == b }

func (rules) Distinct(name, id string) string {
	ext := path.Ext(name)
	for _, l := range []string{".gdoc.html", ".gsheet.html", ".gslides.html", ".gform.html", ".glink.html"} {
		if strings.HasSuffix(name, l) {
			ext = l
		}
	}
	if len(ext) > 16 || ext == name {
		ext = ""
	}
	return shorten(strings.TrimSuffix(name, ext), " ("+id+")"+ext)
}
