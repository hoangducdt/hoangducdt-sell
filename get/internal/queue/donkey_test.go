package queue

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	"sell-get/internal/edonkey"
	"sell-get/internal/fetch"
)

type still bool

func (s still) Idle() bool { return bool(s) }

func TestAJobThatWaitsForPeopleLeavesItsPlaceToOthers(t *testing.T) {
	type task struct {
		worker
		still
	}
	if occupies(task{still: true}) || !occupies(task{still: false}) || !occupies(nil) {
		t.Error("places")
	}
}

func TestAnED2KLinkIsQueuedOnceAndSorted(t *testing.T) {
	dir := t.TempDir()
	q, err := Open(filepath.Join(dir, "jobs.json"), filepath.Join(dir, "down"), fetch.Tuning{})
	if err != nil {
		t.Fatal(err)
	}
	defer q.Close()
	q.settings.Classify, q.closing = true, true
	const link = "ed2k://|file|a.zip|4|0123456789abcdef0123456789abcdef|/"
	t.Setenv("PATH", dir)
	if _, err := q.AddDonkey(link, "", ""); !errors.Is(err, edonkey.ErrMissing) {
		t.Fatal(err)
	}
	for _, name := range []string{edonkey.Daemon, edonkey.Remote} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("#!/bin/sh\n"), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := q.AddDonkey(link, "", "../b.zip"); err != nil {
		t.Fatal(err)
	}
	if j := q.jobs[0]; j.Dir != filepath.Join(dir, "down", "Archives") || filepath.Base(j.Name) != j.Name || j.Size != 4 {
		t.Errorf("%+v", j.File)
	}
	if _, err := q.AddDonkey(link[:len(link)-1]+"h=AB|/", "", ""); !errors.Is(err, ErrTwice) {
		t.Error(err)
	}
	elsewhere := t.TempDir()
	if err := os.Symlink(elsewhere, filepath.Join(dir, "down", "Music")); err != nil {
		t.Fatal(err)
	}
	if _, err := q.AddDonkey("ed2k://|file|a.mp3|4|1123456789abcdef0123456789abcdef|/", "", ""); !errors.Is(err, ErrDir) {
		t.Error(err)
	}
	if _, err := q.AddDonkey("ed2k://|server|a|1|/", "", ""); !errors.Is(err, ErrLink) {
		t.Error(err)
	}
}
