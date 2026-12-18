package limit

import (
	"bytes"
	"context"
	"io"
	"testing"
	"time"
)

// A clock that only moves when waited on: the tests measure how long the limiter makes a copy take.
type fakeClock struct{ t time.Time }

func (c *fakeClock) now() time.Time { return c.t }
func (c *fakeClock) sleep(ctx context.Context, d time.Duration) error {
	c.t = c.t.Add(d)
	return ctx.Err()
}

func fake(c *fakeClock, rate int64) *Limiter {
	l := &Limiter{now: c.now, sleep: c.sleep}
	l.Set(rate)
	return l
}

func TestRate(t *testing.T) {
	c := &fakeClock{t: time.Unix(1000, 0)}
	l := fake(c, 100<<10) // 100 KiB/s
	start := c.t
	n, err := io.Copy(io.Discard, l.Reader(context.Background(), bytes.NewReader(make([]byte, 1<<20))))
	if err != nil || n != 1<<20 {
		t.Fatal(n, err)
	}
	// 1 MiB at 100 KiB/s: ~10 s, less the first second's burst
	if d := c.t.Sub(start); d < 9*time.Second || d > 11*time.Second {
		t.Fatalf("took %v", d)
	}
}

func TestUnlimitedAndChange(t *testing.T) {
	c := &fakeClock{t: time.Unix(1000, 0)}
	l := fake(c, 0)
	_, _ = io.Copy(io.Discard, l.Reader(context.Background(), bytes.NewReader(make([]byte, 8<<20))))
	if c.t != time.Unix(1000, 0) {
		t.Fatal("0: no limit, no waiting")
	}
	l.Set(1 << 20)
	if l.Rate() != 1<<20 {
		t.Fatal(l.Rate())
	}
	_, _ = io.Copy(io.Discard, l.Reader(context.Background(), bytes.NewReader(make([]byte, 4<<20))))
	if d := c.t.Sub(time.Unix(1000, 0)); d < 2*time.Second || d > 4*time.Second {
		t.Fatalf("took %v", d)
	}
	var nilL *Limiter
	r := bytes.NewReader([]byte("x"))
	if nilL.Reader(context.Background(), r) != io.Reader(r) {
		t.Fatal("a nil limiter passes the reader through")
	}
}

func TestCancelled(t *testing.T) {
	l := New(1)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := io.Copy(io.Discard, l.Reader(ctx, bytes.NewReader(make([]byte, 1<<20)))); err == nil {
		t.Fatal("a cancelled transfer stops waiting")
	}
}

// An HTTP body passed through the limiter still says its size (Graph refuses a chunked file body).
func TestLenKept(t *testing.T) {
	r := New(1 << 20).Reader(context.Background(), bytes.NewReader(make([]byte, 300)))
	if l, ok := r.(interface{ Len() int }); !ok || l.Len() != 300 {
		t.Fatal("no length")
	}
}
