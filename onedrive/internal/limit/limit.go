// Package limit caps transfer speed (Settings → OneDrive → upload / download limit, as OneDrive's own):
// a token bucket shared by every transfer of one direction, holding at most one second of bytes.
package limit

import (
	"context"
	"io"
	"sync"
	"time"
)

// Limiter lets through at most Rate bytes a second (0: no limit). Safe for concurrent use.
type Limiter struct {
	mu     sync.Mutex
	rate   int64
	tokens float64
	last   time.Time

	now   func() time.Time
	sleep func(ctx context.Context, d time.Duration) error
}

// New makes a limiter of bytesPerSec (0: none).
func New(bytesPerSec int64) *Limiter {
	l := &Limiter{now: time.Now, sleep: sleepCtx}
	l.Set(bytesPerSec)
	return l
}

func sleepCtx(ctx context.Context, d time.Duration) error {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-t.C:
		return nil
	}
}

// Set changes the rate; transfers under way follow it at once.
func (l *Limiter) Set(bytesPerSec int64) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.rate = max(bytesPerSec, 0)
	l.tokens, l.last = float64(l.rate), l.now()
}

// Rate is the current rate (0: none).
func (l *Limiter) Rate() int64 {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.rate
}

// wait takes n bytes from the bucket, waiting as long as needed.
func (l *Limiter) wait(ctx context.Context, n int) error {
	for {
		l.mu.Lock()
		if l.rate == 0 {
			l.mu.Unlock()
			return nil
		}
		now := l.now()
		l.tokens = min(l.tokens+now.Sub(l.last).Seconds()*float64(l.rate), float64(l.rate))
		l.last = now
		if l.tokens >= float64(n) {
			l.tokens -= float64(n)
			l.mu.Unlock()
			return nil
		}
		d := time.Duration((float64(n) - l.tokens) / float64(l.rate) * float64(time.Second))
		l.mu.Unlock()
		if err := l.sleep(ctx, d); err != nil {
			return err
		}
	}
}

// Reader passes r through the limiter (a nil limiter: r itself).
func (l *Limiter) Reader(ctx context.Context, r io.Reader) io.Reader {
	if l == nil {
		return r
	}
	return &reader{ctx: ctx, l: l, r: r}
}

type reader struct {
	ctx context.Context
	l   *Limiter
	r   io.Reader
}

func (r *reader) Read(p []byte) (int, error) {
	// (reads in pieces no bigger than a tenth of the rate, so a slow limit stays smooth)
	if rate := r.l.Rate(); rate > 0 {
		p = p[:min(len(p), max(int(rate/10), 1024))]
	}
	n, err := r.r.Read(p)
	if n > 0 {
		if werr := r.l.wait(r.ctx, n); werr != nil {
			return n, werr
		}
	}
	return n, err
}

// Len is what is left to read when the source knows it (a bytes.Reader): an HTTP request body passed
// through the limiter still says its size (graph.Client sets Content-Length from it).
func (r *reader) Len() int {
	if l, ok := r.r.(interface{ Len() int }); ok {
		return l.Len()
	}
	return 0
}
