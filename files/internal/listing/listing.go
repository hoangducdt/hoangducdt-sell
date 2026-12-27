package listing

import (
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"sell-files/internal/ops"
	"sell-files/internal/paths"

	"golang.org/x/text/collate"
	"golang.org/x/text/language"
)

type Entry struct {
	Path   string `json:"p"`
	Name   string `json:"n"`
	Dir    bool   `json:"d,omitempty"`
	Link   bool   `json:"l,omitempty"`
	Broken bool   `json:"b,omitempty"`
	Hidden bool   `json:"h,omitempty"`
	Size   int64  `json:"s"`
	Time   int64  `json:"t"`
	Mime   string `json:"m"`
	Order  int    `json:"o"`
}

const statters = 16

func Read(dir string, types *Types) ([]Entry, error) {
	f, err := os.Open(dir)
	if err != nil {
		return nil, err
	}
	names, err := f.ReadDir(-1)
	f.Close()
	if err != nil && len(names) == 0 {
		return nil, err
	}
	hidden := hiddenList(dir)
	all := make([]Entry, len(names))
	keep := make([]bool, len(names))
	var wg sync.WaitGroup
	next := make(chan int)
	for range min(statters, len(names)) {
		wg.Go(func() {
			for i := range next {
				all[i], keep[i] = one(dir, names[i], types, hidden)
			}
		})
	}
	for i := range names {
		next <- i
	}
	close(next)
	wg.Wait()
	out := make([]Entry, 0, len(names))
	for i, k := range keep {
		if k {
			out = append(out, all[i])
		}
	}
	sortNames(out)
	return out, nil
}

func one(dir string, d fs.DirEntry, types *Types, hidden map[string]bool) (Entry, bool) {
	name := d.Name()
	if ops.IsPart(name) {
		return Entry{}, false
	}
	p := filepath.Join(dir, name)
	e := Entry{Path: paths.Encode(p), Name: paths.Shown(name), Hidden: name[0] == '.' || hidden[name]}
	fi, err := os.Lstat(p)
	if err != nil {
		if os.IsNotExist(err) {
			return Entry{}, false
		}
		e.Broken, e.Dir = true, d.IsDir()
		e.Mime = types.Of(name, d.Type())
		return e, true
	}
	if fi.Mode()&fs.ModeSymlink != 0 {
		e.Link = true
		if to, err := os.Stat(p); err == nil {
			fi = to
		} else {
			e.Broken = true
		}
	}
	e.Dir = fi.IsDir()
	if !e.Dir {
		e.Size = fi.Size()
	}
	e.Time = fi.ModTime().UnixMilli()
	e.Mime = types.Of(name, fi.Mode())
	return e, true
}

func hiddenList(dir string) map[string]bool {
	m := map[string]bool{}
	f := filepath.Join(dir, ".hidden")
	fi, err := os.Lstat(f)
	if err != nil || !fi.Mode().IsRegular() || fi.Size() > 1<<20 {
		return m
	}
	b, err := os.ReadFile(f)
	if err != nil {
		return m
	}
	for line := range strings.SplitSeq(string(b), "\n") {
		if line != "" {
			m[line] = true
		}
	}
	return m
}

func sortNames(list []Entry) {
	c := collate.New(language.Vietnamese, collate.Numeric, collate.IgnoreCase)
	c.Sort(byName(list))
	for i := range list {
		list[i].Order = i
	}
}

type byName []Entry

func (b byName) Len() int           { return len(b) }
func (b byName) Swap(i, j int)      { b[i], b[j] = b[j], b[i] }
func (b byName) Bytes(i int) []byte { return []byte(b[i].Name) }
