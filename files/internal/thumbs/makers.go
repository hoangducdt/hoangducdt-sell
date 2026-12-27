package thumbs

import (
	"bufio"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
)

func loadMakers(dirs []string) map[string][]string {
	out := map[string][]string{}
	for i := len(dirs) - 1; i >= 0; i-- {
		files, _ := filepath.Glob(filepath.Join(dirs[i], "thumbnailers", "*.thumbnailer"))
		for _, f := range files {
			argv, mimes := readMaker(f)
			for _, m := range mimes {
				out[m] = argv
			}
		}
	}
	return out
}

func readMaker(file string) ([]string, []string) {
	f, err := os.Open(file)
	if err != nil {
		return nil, nil
	}
	defer f.Close()
	keys := map[string]string{}
	for sc := bufio.NewScanner(f); sc.Scan(); {
		if k, v, ok := strings.Cut(sc.Text(), "="); ok {
			keys[strings.TrimSpace(k)] = strings.TrimSpace(v)
		}
	}
	argv := split(keys["Exec"])
	if len(argv) == 0 {
		return nil, nil
	}
	if t := keys["TryExec"]; t != "" {
		if _, err := exec.LookPath(t); err != nil {
			return nil, nil
		}
	}
	bin, err := exec.LookPath(argv[0])
	if err != nil {
		return nil, nil
	}
	argv[0] = bin
	var mimes []string
	for m := range strings.SplitSeq(keys["MimeType"], ";") {
		if m != "" {
			mimes = append(mimes, m)
		}
	}
	return argv, mimes
}

func split(s string) []string {
	var out []string
	var cur strings.Builder
	quote, open := byte(0), false
	for i := 0; i < len(s); i++ {
		c := s[i]
		switch {
		case c == '\\' && quote != '\'' && i+1 < len(s):
			i++
			cur.WriteByte(s[i])
			open = true
		case quote != 0 && c == quote:
			quote = 0
		case quote == 0 && (c == '"' || c == '\''):
			quote, open = c, true
		case quote == 0 && c == ' ':
			if open {
				out = append(out, cur.String())
				cur.Reset()
				open = false
			}
		default:
			cur.WriteByte(c)
			open = true
		}
	}
	if open {
		out = append(out, cur.String())
	}
	return out
}

func fill(argv []string, in, uri, to string, size int) []string {
	out := make([]string, len(argv))
	r := strings.NewReplacer("%%", "%", "%i", in, "%u", uri, "%o", to, "%s", strconv.Itoa(size))
	for i, a := range argv {
		if i == 0 {
			out[i] = a
			continue
		}
		out[i] = r.Replace(a)
	}
	return out
}
