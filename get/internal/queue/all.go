package queue

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"sell-get/internal/fetch"
)

var (
	Afters   = []string{"", "close", "sleep", "off"}
	ErrAfter = errors.New("after")
	startNew = []string{fetch.Changed, fetch.Lost, fetch.Mismatch}
)

func (q *Queue) each(change func(*Job)) {
	q.mu.Lock()
	for _, j := range q.jobs {
		change(j)
	}
	q.fill()
	q.mu.Unlock()
	q.touched()
}

func (q *Queue) PauseAll() {
	q.each(func(j *Job) {
		if j.State == Queued || j.State == Waiting || j.State == Running && !(j.Torrent != nil && q.seeding(j)) {
			j.State = Paused
			q.halt(j)
		}
	})
}

func (q *Queue) ResumeAll() {
	q.each(func(j *Job) {
		if j.State == Paused || j.State == Waiting || j.State == Failed && !slices.Contains(startNew, j.Trouble) {
			j.State, j.Trouble, j.Detail, j.Ended, j.Tries = Queued, "", "", 0, 0
		}
	})
}

func (q *Queue) seeding(j *Job) bool {
	r := q.live[j.ID]
	if r == nil {
		return false
	}
	s, ok := r.task.(interface{ Seeding() bool })
	return ok && s.Seeding()
}

func products(f fetch.File) ([]string, bool) {
	if !filepath.IsAbs(f.Dir) {
		return nil, false
	}
	dir := filepath.Clean(f.Dir)
	if f.Torrent != nil {
		return torrentProducts(dir, f.Torrent.Files), false
	}
	if len(f.Made) == 0 {
		name := filepath.Base(f.Name)
		_, err := os.Lstat(filepath.Join(dir, name))
		return nil, name == f.Name && name != "." && name != ".." && err == nil
	}
	var out []string
	kept := false
	for _, m := range f.Made {
		if m.Name == "" || m.Name == "." || m.Name == ".." || filepath.Base(m.Name) != m.Name {
			continue
		}
		path := filepath.Join(dir, m.Name)
		st, err := os.Lstat(path)
		if err != nil {
			continue
		}
		if !m.Same(st) {
			kept = true
			continue
		}
		out = append(out, path)
	}
	return out, kept
}

func torrentProducts(dir string, files []fetch.TorrentFile) []string {
	own := map[string]map[string]bool{}
	var roots []string
	for _, file := range files {
		if file.Pad {
			continue
		}
		rel := filepath.Clean(filepath.FromSlash(file.Path))
		if rel == "." || filepath.IsAbs(rel) || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
			return nil
		}
		root, _, _ := strings.Cut(rel, string(filepath.Separator))
		if own[root] == nil {
			own[root] = map[string]bool{}
			roots = append(roots, root)
		}
		own[root][rel] = true
	}
	var out []string
	for _, root := range roots {
		out = append(out, rootProducts(dir, root, own[root])...)
	}
	return out
}

func rootProducts(dir, root string, own map[string]bool) []string {
	top := filepath.Join(dir, root)
	st, err := os.Lstat(top)
	if err != nil {
		return nil
	}
	if st.Mode().IsRegular() {
		if own[root] {
			return []string{top}
		}
		return nil
	}
	if !st.IsDir() {
		return nil
	}
	var mine []string
	stranger := false
	filepath.WalkDir(top, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			stranger = true
			return nil
		}
		if d.IsDir() {
			return nil
		}
		rel, _ := filepath.Rel(dir, path)
		if own[rel] && d.Type().IsRegular() {
			mine = append(mine, path)
		} else {
			stranger = true
		}
		return nil
	})
	if !stranger {
		return []string{top}
	}
	return mine
}

func (q *Queue) After(how string) error {
	if !slices.Contains(Afters, how) {
		return ErrAfter
	}
	q.mu.Lock()
	q.after, q.due = how, time.Time{}
	q.mu.Unlock()
	q.touched()
	return nil
}

func (q *Queue) finished() bool {
	return !slices.ContainsFunc(q.jobs, func(j *Job) bool {
		return j.State == Queued || j.State == Waiting || j.State == Running && !q.seeding(j)
	})
}

func (q *Queue) arm() {
	if q.after != "" && q.due.IsZero() && q.finished() {
		q.due = time.Now().Add(q.Grace)
	}
}

func (q *Queue) Leaving() (how string, left int) {
	q.mu.Lock()
	defer q.mu.Unlock()
	if q.due.IsZero() {
		return q.after, 0
	}
	return q.after, max(1, int(time.Until(q.due).Round(time.Second)/time.Second))
}

func (q *Queue) Go() (changed bool) {
	q.mu.Lock()
	if q.due.IsZero() {
		q.mu.Unlock()
		return false
	}
	if !q.finished() {
		q.due = time.Time{}
		q.mu.Unlock()
		return true
	}
	if time.Now().Before(q.due) {
		q.mu.Unlock()
		return true
	}
	how := q.after
	q.after, q.due = "", time.Time{}
	q.mu.Unlock()
	q.Leave(how)
	return true
}
