package listing

import (
	"bufio"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

type rule struct {
	mime   string
	weight int
}

type Types struct {
	suffix map[string]rule
	whole  map[string]rule
}

func LoadTypes(dirs []string) *Types {
	t := &Types{suffix: map[string]rule{}, whole: map[string]rule{}}
	for i := len(dirs) - 1; i >= 0; i-- {
		t.read(filepath.Join(dirs[i], "mime", "globs2"))
	}
	return t
}

func (t *Types) read(file string) {
	f, err := os.Open(file)
	if err != nil {
		return
	}
	defer f.Close()
	seen := map[string]bool{}
	for sc := bufio.NewScanner(f); sc.Scan(); {
		part := strings.SplitN(sc.Text(), ":", 4)
		if len(part) < 3 || strings.HasPrefix(part[0], "#") {
			continue
		}
		weight, err := strconv.Atoi(part[0])
		if err != nil {
			continue
		}
		into, key := t.whole, strings.ToLower(part[2])
		if strings.HasPrefix(key, "*.") {
			into, key = t.suffix, key[1:]
		}
		if strings.ContainsAny(key, "*?[") {
			continue
		}
		if old, ok := into[key]; !ok || !seen[key] || weight > old.weight {
			into[key] = rule{part[1], weight}
		}
		seen[key] = true
	}
}

func (t *Types) Of(name string, mode fs.FileMode) string {
	switch {
	case mode.IsDir():
		return "inode/directory"
	case mode&fs.ModeSymlink != 0:
		return "inode/symlink"
	case mode&fs.ModeNamedPipe != 0:
		return "inode/fifo"
	case mode&fs.ModeSocket != 0:
		return "inode/socket"
	case mode&fs.ModeCharDevice != 0:
		return "inode/chardevice"
	case mode&fs.ModeDevice != 0:
		return "inode/blockdevice"
	}
	low := strings.ToLower(name)
	if r, ok := t.whole[low]; ok {
		return r.mime
	}
	best := rule{weight: -1}
	for i := 0; i < len(low); i++ {
		if low[i] != '.' {
			continue
		}
		if r, ok := t.suffix[low[i:]]; ok && r.weight > best.weight {
			best = r
		}
	}
	if best.weight >= 0 {
		return best.mime
	}
	return "application/octet-stream"
}
