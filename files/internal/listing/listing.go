package listing

import (
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"sync"

	"sell-files/internal/cloud"
	"sell-files/internal/ops"
	"sell-files/internal/paths"

	"golang.org/x/text/collate"
	"golang.org/x/text/language"
)

type Entry struct {
	Path   string   `json:"p"`
	Name   string   `json:"n"`
	Dir    bool     `json:"d,omitempty"`
	Link   bool     `json:"l,omitempty"`
	Broken bool     `json:"b,omitempty"`
	Hidden bool     `json:"h,omitempty"`
	Size   int64    `json:"s"`
	Time   int64    `json:"t"`
	Mime   string   `json:"m"`
	Up     []string `json:"u,omitempty"`
	Order  int      `json:"o"`
	Cloud  string   `json:"c,omitempty"`
	Kept   bool     `json:"k,omitempty"`
}

const statters = 16

var readDir = func(f *os.File) ([]os.DirEntry, error) { return f.ReadDir(-1) }

type Partial struct{ Err error }

func (p *Partial) Error() string { return "partial: " + p.Err.Error() }
func (p *Partial) Unwrap() error { return p.Err }

type Mark struct {
	Path  string `json:"p"`
	Cloud string `json:"c"`
	Kept  bool   `json:"k,omitempty"`
}

func Marks(list []Entry) []Mark {
	all := make([]Mark, len(list))
	var wg sync.WaitGroup
	next := make(chan int)
	for range min(statters, len(list)) {
		wg.Go(func() {
			for i := range next {
				if p, err := paths.Decode(list[i].Path); err == nil {
					all[i].Path = list[i].Path
					all[i].Cloud, all[i].Kept = cloud.Read(p)
				}
			}
		})
	}
	for i := range list {
		next <- i
	}
	close(next)
	wg.Wait()
	return slices.DeleteFunc(all, func(m Mark) bool { return m.Cloud == "" })
}

func Read(dir string, types *Types) ([]Entry, error) {
	f, err := os.Open(dir)
	if err != nil {
		return nil, err
	}
	names, cut := readDir(f)
	f.Close()
	if cut != nil && len(names) == 0 {
		return nil, cut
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
	if cut != nil {
		return out, &Partial{cut}
	}
	return out, nil
}

func one(dir string, d fs.DirEntry, types *Types, hidden map[string]bool) (Entry, bool) {
	name := d.Name()
	if ops.Half(dir, name) {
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
	e.Up = types.Up(e.Mime)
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
	var buf collate.Buffer
	c := collate.New(language.Vietnamese, collate.IgnoreCase)
	keys := make([]naturalKey, len(list))
	for i := range list {
		keys[i] = keyOf(c, &buf, list[i].Name)
	}
	idx := make([]int, len(list))
	for i := range idx {
		idx[i] = i
	}
	sort.SliceStable(idx, func(x, y int) bool { return keys[idx[x]].less(keys[idx[y]]) })
	sorted := make([]Entry, len(list))
	for i, j := range idx {
		sorted[i] = list[j]
		sorted[i].Order = i
	}
	copy(list, sorted)
}
