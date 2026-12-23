package limit

import (
	"bytes"
	"context"
	"io"
	"testing"
	"time"
)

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
	l := fake(c, 100<<10)
	start := c.t
	n, err := io.Copy(io.Discard, l.Reader(context.Background(), bytes.NewReader(make([]byte, 1<<20))))
	if err != nil || n != 1<<20 {
		t.Fatal(n, err)
	}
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

func TestLenKept(t *testing.T) {
	r := New(1<<20).Reader(context.Background(), bytes.NewReader(make([]byte, 300)))
	if l, ok := r.(interface{ Len() int }); !ok || l.Len() != 300 {
		t.Fatal("no length")
	}
}

func TestLoweredBelowWhatWasJustRead(t *testing.T) {
	c := &fakeClock{t: time.Unix(1000, 0)}
	l := fake(c, 10<<10)
	bg, cancel := context.WithCancel(context.Background())
	defer cancel()
	waits := 0
	l.sleep = func(ctx context.Context, d time.Duration) error {
		if waits++; waits > 20 {
			cancel()
		}
		return c.sleep(ctx, d)
	}
	if err := l.wait(bg, 32<<10); err != nil {
		t.Fatalf("32 KB at 10 KB/s never ends: %v", err)
	}
	start := c.t
	if err := l.wait(bg, 1<<10); err != nil {
		t.Fatal(err)
	}
	if d := c.t.Sub(start); d < 2*time.Second || d > 4*time.Second {
		t.Fatalf("the bytes over the limit are not paid back: %v", d)
	}
}
