package queue

import (
	"errors"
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

func products(f fetch.File) []string {
	if f.Name == "" || f.Name == "." || f.Name == ".." || filepath.Base(f.Name) != f.Name || !filepath.IsAbs(f.Dir) {
		return nil
	}
	names := []string{f.Name}
	if f.Media != nil && f.Media.Loose {
		stem := strings.TrimSuffix(f.Name, filepath.Ext(f.Name))
		for _, sub := range f.Media.Subs {
			names = append(names, stem+"."+sub+".srt")
		}
	}
	var out []string
	for _, name := range names {
		path := filepath.Join(f.Dir, name)
		if _, err := os.Lstat(path); err == nil && filepath.Dir(path) == filepath.Clean(f.Dir) {
			out = append(out, path)
		}
	}
	return out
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
