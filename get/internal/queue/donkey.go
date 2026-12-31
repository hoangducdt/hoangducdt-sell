package queue

import (
	"os"
	"path/filepath"
	"time"

	"sell-get/internal/edonkey"
	"sell-get/internal/fetch"
)

func occupies(task worker) bool {
	if s, ok := task.(interface{ Seeding() bool }); ok && s.Seeding() {
		return false
	}
	s, ok := task.(interface{ Idle() bool })
	return !ok || !s.Idle()
}

func (q *Queue) donkeySettings() edonkey.Settings {
	s := q.settings
	return edonkey.Settings{Down: s.Limit, Up: s.Torrent.Up, NoUPnP: s.Torrent.NoUPnP, Proxy: s.Proxy}
}

func within(root, dir string) bool {
	if !Usable(root) {
		return false
	}
	_ = os.Mkdir(dir, 0o755)
	st, err := os.Lstat(dir)
	return err == nil && st.IsDir()
}

func (q *Queue) AddDonkey(raw, dir, name string) (int64, error) {
	link, ok := edonkey.Parse(raw)
	if !ok {
		return 0, ErrLink
	}
	if !edonkey.Installed() {
		return 0, edonkey.ErrMissing
	}
	if name = fetch.CleanName(name); name == "" {
		name = fetch.CleanName(link.Name)
	}
	q.mu.Lock()
	root := ""
	if dir == "" {
		dir = q.dir()
		if q.settings.Classify {
			root, dir = dir, filepath.Join(dir, fetch.Category(name))
		}
	}
	for _, j := range q.jobs {
		if j.Donkey != nil && j.Donkey.Hash == link.Hash && j.State != Done {
			q.mu.Unlock()
			return 0, ErrTwice
		}
	}
	if root != "" && !within(root, dir) || !Usable(dir) {
		q.mu.Unlock()
		return 0, ErrDir
	}
	q.next++
	id := q.next
	q.jobs = append(q.jobs, &Job{ID: id, State: Queued, Added: time.Now().UnixMilli(),
		File: fetch.File{URL: link.String(), Dir: filepath.Clean(dir), Name: name, Size: link.Size, Ranged: true, Donkey: &fetch.Donkey{Hash: link.Hash}}})
	q.fill()
	q.mu.Unlock()
	q.touched()
	return id, nil
}
