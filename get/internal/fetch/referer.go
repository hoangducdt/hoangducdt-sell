package fetch

import (
	"net/http"
	"net/url"
)

func Referer(page, link string) string {
	from, err := url.Parse(page)
	if err != nil || !webScheme(from) {
		return ""
	}
	to, err := url.Parse(link)
	if err != nil || from.Scheme == "https" && to.Scheme != "https" {
		return ""
	}
	from.User, from.Fragment, from.RawFragment = nil, "", ""
	if SameSite(page, link) {
		return from.String()
	}
	return Origin(page)
}

func Origin(page string) string {
	u, err := url.Parse(page)
	if err != nil || !webScheme(u) {
		return ""
	}
	return u.Scheme + "://" + u.Host + "/"
}

func tellReferer(r *http.Request, page string) {
	if from := Referer(page, r.URL.String()); from != "" {
		r.Header.Set("Referer", from)
	} else {
		r.Header.Del("Referer")
	}
}
