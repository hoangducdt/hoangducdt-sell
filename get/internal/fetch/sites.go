package fetch

import (
	"net/url"
	"regexp"
	"strings"
)

var paperID = regexp.MustCompile(`^/abs/([0-9]{4}\.[0-9]{4,5}|[A-Za-z][A-Za-z0-9.-]*/[0-9]{7})(v[1-9][0-9]*)?/?$`)

func Paper(link string) (string, string) {
	u, err := url.Parse(link)
	if err != nil || u.User != nil || !webScheme(u) || !(strings.EqualFold(u.Host, "arxiv.org") || strings.EqualFold(u.Host, "www.arxiv.org")) {
		return "", ""
	}
	m := paperID.FindStringSubmatch(u.Path)
	if m == nil {
		return "", ""
	}
	id := m[1] + m[2]
	return "https://arxiv.org/pdf/" + id, strings.ReplaceAll(id, "/", "-") + ".pdf"
}

func Bilibili(link string) bool {
	u, err := url.Parse(link)
	if err != nil || u.User != nil || !webScheme(u) {
		return false
	}
	switch strings.ToLower(u.Host) {
	case "b23.tv":
		return len(u.Path) > 1
	case "bilibili.com", "www.bilibili.com", "m.bilibili.com":
		return strings.HasPrefix(u.Path, "/video/") || strings.HasPrefix(u.Path, "/bangumi/play/")
	}
	return false
}
