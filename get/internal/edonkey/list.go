package edonkey

import (
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

var (
	entryPattern    = regexp.MustCompile(`^ > ([0-9A-F]{32})\t(.*)$`)
	progressPattern = regexp.MustCompile(`\[([0-9.]+)%\]\s*([0-9]+)/\s*([0-9]+)`)
	partPattern     = regexp.MustCompile(`\t([A-Z][A-Za-z ]+)\t[0-9]+\.part\.met`)
)

type Progress struct {
	Share   float64
	Active  int
	Sources int
	State   string
}

func entries(answer string, each func(hash, rest, next string)) {
	lines := strings.Split(answer, "\n")
	for i, line := range lines {
		if m := entryPattern.FindStringSubmatch(strings.TrimRight(line, "\r")); m != nil {
			next := ""
			if i+1 < len(lines) {
				next = lines[i+1]
			}
			each(strings.ToLower(m[1]), m[2], next)
		}
	}
}

func parseDownloads(answer string) map[string]Progress {
	out := map[string]Progress{}
	entries(answer, func(hash, _, next string) {
		var p Progress
		if m := progressPattern.FindStringSubmatch(next); m != nil {
			percent, _ := strconv.ParseFloat(m[1], 64)
			p.Share = min(percent/100, 1)
			p.Active, _ = strconv.Atoi(m[2])
			p.Sources, _ = strconv.Atoi(m[3])
		}
		if m := partPattern.FindStringSubmatch(next); m != nil {
			p.State = m[1]
		}
		out[hash] = p
	})
	return out
}

func parseFinished(answer, incoming string) map[string]string {
	out := map[string]string{}
	entries(answer, func(hash, path, _ string) {
		if filepath.Dir(path) == incoming {
			out[hash] = path
		}
	})
	return out
}
