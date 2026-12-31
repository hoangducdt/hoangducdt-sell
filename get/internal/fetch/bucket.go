package fetch

import (
	"context"
	"sync"
	"time"
)

type Bucket struct {
	mu    sync.Mutex
	rate  int64
	next  time.Time
	reset chan struct{}
}

func (b *Bucket) SetRate(bytesPerSecond int64) {
	b.mu.Lock()
	b.rate, b.next = max(0, bytesPerSecond), time.Time{}
	if b.reset != nil {
		close(b.reset)
		b.reset = nil
	}
	b.mu.Unlock()
}

func (b *Bucket) Wait(ctx context.Context, n int) error {
	b.mu.Lock()
	if b.rate == 0 {
		b.mu.Unlock()
		return ctx.Err()
	}
	now := time.Now()
	if b.next.Before(now) {
		b.next = now
	}
	pause := b.next.Sub(now)
	b.next = b.next.Add(time.Duration(float64(n) / float64(b.rate) * float64(time.Second)))
	if b.reset == nil {
		b.reset = make(chan struct{})
	}
	reset := b.reset
	b.mu.Unlock()
	return sleepUntil(ctx, pause, reset)
}

func sleep(ctx context.Context, d time.Duration) error { return sleepUntil(ctx, d, nil) }

func sleepUntil(ctx context.Context, d time.Duration, woken <-chan struct{}) error {
	if d <= 0 {
		return ctx.Err()
	}
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-woken:
		return ctx.Err()
	case <-t.C:
		return nil
	}
}
