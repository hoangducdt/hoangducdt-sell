package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"os/signal"
	"slices"
	"syscall"
	"time"

	"sell-night/internal/colour"
	"sell-night/internal/plan"
	"sell-night/internal/way"
)

const (
	step    = 40 * time.Millisecond
	fadeFor = 800 * time.Millisecond
	leaving = 400 * time.Millisecond
	soonest = time.Second
	noGamma = 3
	latest  = time.Minute
	close1  = 0.5
)

type lamp struct {
	w    *way.Conn
	said string
	now  float64
}

type report struct {
	Lit     int `json:"lit"`
	Refused int `json:"refused"`
	Temp    int `json:"temp"`
}

func (l *lamp) paint(all map[*way.Screen]bool) error {
	scale := colour.Scale(l.now)
	for _, s := range l.w.Screens() {
		if s.Size > 0 && (all == nil || all[s]) {
			if err := l.w.Paint(s, colour.Ramps(s.Size, scale)); err != nil {
				return err
			}
		}
	}
	return nil
}

func (l *lamp) refused() bool {
	return slices.ContainsFunc(l.w.Screens(), func(s *way.Screen) bool { return s.Refused })
}

func (l *lamp) tell(out io.Writer, target float64) {
	r := report{Temp: int(math.Round(target))}
	for _, s := range l.w.Screens() {
		if s.Size > 0 {
			r.Lit++
		}
		if s.Refused {
			r.Refused++
		}
	}
	if raw, _ := json.Marshal(r); string(raw) != l.said {
		l.said = string(raw)
		fmt.Fprintln(out, l.said)
	}
}

func orders(in io.Reader) <-chan plan.Order {
	ch := make(chan plan.Order)
	go func() {
		defer close(ch)
		s := bufio.NewScanner(in)
		for s.Scan() {
			var o plan.Order
			if err := json.Unmarshal(s.Bytes(), &o); err != nil {
				fmt.Fprintln(os.Stderr, "sell-night:", err)
				continue
			}
			ch <- o
		}
	}()
	return ch
}

func run(in io.Reader, out io.Writer, stop <-chan os.Signal) error {
	w, err := way.Dial()
	if err != nil {
		return err
	}
	defer w.Close()
	l := &lamp{w: w, now: colour.Coldest}
	var p *plan.Plan
	from, to := l.now, l.now
	var begun time.Time
	length, ending := fadeFor, false
	aim := func(k float64, over time.Duration) {
		if k != to {
			from, to, begun, length = l.now, k, time.Now(), over
		}
	}
	wake := time.NewTimer(time.Hour)
	defer wake.Stop()
	asked := orders(in)
	patience, tryAt := soonest, time.Time{}
	painted := map[*way.Screen]int{}
	for {
		next := time.Hour
		if p != nil && !ending {
			var k float64
			k, next = p.At(time.Now())
			aim(k, fadeFor)
		}
		if l.now != to {
			l.now = colour.Mix(from, to, float64(time.Since(begun))/float64(length))
			if time.Since(begun) >= length || math.Abs(l.now-to) < close1 {
				l.now = to
			}
			if err := l.paint(nil); err != nil {
				return err
			}
		}
		if l.now != to {
			next = step
		} else if ending {
			return nil
		}
		if p != nil {
			l.tell(out, to)
			if !l.refused() {
				patience, tryAt = soonest, time.Time{}
			} else if tryAt.IsZero() {
				tryAt = time.Now().Add(patience)
			}
			if !tryAt.IsZero() && !ending {
				next = min(next, max(0, time.Until(tryAt)))
			}
		}
		wake.Reset(next)
		select {
		case <-stop:
			ending, asked, stop = true, nil, nil
			aim(colour.Coldest, leaving)
		case o, more := <-asked:
			if !more {
				ending, asked = true, nil
				aim(colour.Coldest, leaving)
				break
			}
			made, err := plan.From(o)
			if err != nil {
				fmt.Fprintln(os.Stderr, "sell-night:", err)
				break
			}
			p, patience, tryAt = &made, soonest/2, time.Now()
		case m, open := <-w.Events():
			if !open {
				return w.Err()
			}
			changed, err := w.Handle(m)
			if err != nil {
				return err
			}
			if !changed {
				break
			}
			fresh, sizes := map[*way.Screen]bool{}, map[*way.Screen]int{}
			for _, s := range w.Screens() {
				fresh[s] = painted[s] != s.Size
				sizes[s] = s.Size
			}
			painted = sizes
			if err := l.paint(fresh); err != nil {
				return err
			}
		case <-wake.C:
			if tryAt.IsZero() || time.Now().Before(tryAt) {
				break
			}
			patience, tryAt = min(latest, patience*2), time.Time{}
			if err := w.AskAgain(); err != nil {
				return err
			}
		}
	}
}

func main() {
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGTERM, syscall.SIGINT, syscall.SIGHUP)
	if err := run(os.Stdin, os.Stdout, stop); err != nil {
		fmt.Fprintln(os.Stderr, "sell-night:", err)
		if errors.Is(err, way.ErrNoGamma) {
			os.Exit(noGamma)
		}
		os.Exit(1)
	}
}
