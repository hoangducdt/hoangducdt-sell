package main

import (
	"context"
	"errors"
	"net/url"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
)

var edFile = regexp.MustCompile(`(?i)^ed2k://\|file\|([^|]+)\|([0-9]+)\|[0-9a-f]{32}\|(?:[hp]=[^|\s]+\|)*/(?:\|sources,[^|\s]+\|/)?$`)

func handoff(o order) error {
	link := strings.TrimSpace(o.URL)
	if len(link) > 8192 {
		return errors.New("link")
	}
	m := edFile.FindStringSubmatch(link)
	if m == nil {
		return errors.New("link")
	}
	name, err := url.PathUnescape(m[1])
	if err != nil || name == "" || name == "." || name == ".." || strings.ContainsAny(name, "/\\|") || strings.ContainsFunc(name, unicode.IsControl) {
		return errors.New("link")
	}
	if _, err := strconv.ParseInt(m[2], 10, 64); err != nil {
		return errors.New("link")
	}
	if o.Hash != "" || o.Media != nil || o.Visit.Cookie != "" || o.Dir != nil && *o.Dir != "" {
		return errors.New("edoptions")
	}
	ctx, stop := context.WithTimeout(context.Background(), 10*time.Second)
	defer stop()
	if err := exec.CommandContext(ctx, "ed2k", link).Run(); err != nil {
		return errors.New("amule")
	}
	return nil
}
