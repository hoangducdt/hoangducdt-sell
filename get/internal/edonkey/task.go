package edonkey

import (
	"context"
	"errors"
	"net/http"
	"sync"
	"time"

	"sell-get/internal/fetch"
)

const (
	Missing      = "amule"
	NoProxy      = "edproxy"
	mostAbsences = 15
	mostFailures = 5
)

type Task struct {
	mu     sync.Mutex
	f      fetch.File
	live   Progress
	e      *Engine
	client *http.Client
}

func NewTask(f fetch.File, e *Engine, client *http.Client) *Task {
	return &Task{f: f, e: e, client: client}
}

func (t *Task) File() fetch.File {
	t.mu.Lock()
	defer t.mu.Unlock()
	f := t.f
	if f.Donkey != nil {
		own := *f.Donkey
		f.Donkey = &own
	}
	return f
}

func (t *Task) Durable() fetch.File { return t.File() }

func (t *Task) Live() Progress {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.live
}

func (t *Task) Idle() bool { return t.Live().Active == 0 }

func (t *Task) show(p Progress) {
	t.mu.Lock()
	t.live = p
	t.f.Donkey.Got = int64(p.Share * float64(t.f.Size))
	t.mu.Unlock()
}

func (t *Task) Run(ctx context.Context) error {
	link, ok := Parse(t.f.URL)
	if !ok {
		return fetch.Fault(fetch.Status, "link")
	}
	if err := t.e.hold(ctx, link.Hash); err != nil {
		return err
	}
	defer t.e.free(link.Hash)
	if err := t.e.Acquire(ctx, t.client); err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if errors.Is(err, ErrMissing) {
			return fetch.Fault(Missing, err.Error())
		}
		if errors.Is(err, ErrProxy) {
			return fetch.Fault(NoProxy, err.Error())
		}
		return fetch.Passing(err.Error())
	}
	defer t.e.Release()
	err := t.follow(ctx, link)
	if ctx.Err() != nil {
		_, _ = t.e.command(context.WithoutCancel(ctx), "pause "+link.Hash)
	}
	return err
}

func (t *Task) begin(ctx context.Context, link Link) error {
	_, err := t.e.command(ctx, "add "+link.String())
	if err == nil {
		_, err = t.e.command(ctx, "resume "+link.Hash)
	}
	return err
}

func (t *Task) follow(ctx context.Context, link Link) error {
	if err := t.begin(ctx, link); err != nil {
		return fetch.Passing(err.Error())
	}
	absent, failed := 0, 0
	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(pollEvery):
		}
		loads, finished, err := t.e.Look(ctx)
		if err != nil {
			if failed++; failed >= mostFailures || !t.e.running() {
				return fetch.Passing(err.Error())
			}
			continue
		}
		failed = 0
		if path := finished[link.Hash]; path != "" {
			return t.finish(ctx, path)
		}
		p, known := loads[link.Hash]
		if !known {
			if absent++; absent%mostAbsences == 0 {
				return fetch.Passing("the link was not accepted")
			}
			continue
		}
		absent = 0
		switch p.State {
		case "Insufficient disk space":
			return fetch.Fault(fetch.Space, p.State)
		case "Erroneous":
			return fetch.Fault(fetch.Write, p.State)
		}
		t.show(p)
	}
}

func (t *Task) finish(ctx context.Context, path string) error {
	name, err := fetch.Place(path, t.f.Dir, t.f.Name)
	if err != nil {
		return fetch.WriteFault(err)
	}
	t.mu.Lock()
	t.f.Name, t.f.Donkey.Got, t.live = name, t.f.Size, Progress{}
	t.f.Made = append(t.f.Made, fetch.Mark(t.f.Dir, name))
	t.mu.Unlock()
	_, _ = t.e.command(context.WithoutCancel(ctx), "reload shared")
	return nil
}
