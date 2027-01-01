package fetch

import (
	"slices"
	"time"
)

const (
	PartDone = "done"
	PartRun  = "run"
	PartSlow = "slow"
	PartNew  = "new"
	PartWait = "wait"
	PartIdle = "idle"

	settled = 3 * time.Second
	fresh   = 5 * time.Second
	tick    = 500 * time.Millisecond
)

type Piece struct {
	From  int64  `json:"from"`
	To    int64  `json:"to"`
	At    int64  `json:"at"`
	Rate  int64  `json:"rate"`
	State string `json:"state"`
}

type Detail struct {
	Parts []Piece `json:"parts"`
	Lines int     `json:"lines"`
	Why   string  `json:"why,omitempty"`
}

type meter struct {
	began time.Time
	mark  time.Time
	bytes int64
	rate  float64
	split bool
	waits bool
}

func (m *meter) add(n int, now time.Time) {
	m.bytes += int64(n)
	d := now.Sub(m.mark)
	if d < tick {
		return
	}
	v := float64(m.bytes) / d.Seconds()
	if m.rate > 0 {
		v = 0.6*m.rate + 0.4*v
	}
	m.rate, m.bytes, m.mark = v, 0, now
}

func (m *meter) speed(now time.Time) int64 {
	d := now.Sub(m.mark)
	if m.waits {
		return 0
	}
	if m.rate > 0 && d < 3*tick {
		return int64(m.rate)
	}
	return int64(float64(m.bytes) / max(d, tick).Seconds())
}

func (t *Task) working() int {
	n := 0
	for _, m := range t.busy {
		if !m.waits {
			n++
		}
	}
	return n
}

func (t *Task) Lines() int {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.working()
}

func (t *Task) Detail() Detail {
	t.mu.Lock()
	defer t.mu.Unlock()
	now := time.Now()
	d := Still(t.f, t.tune.Parts)
	d.Lines = t.working()
	var rates []int64
	for i, m := range t.busy {
		if d.Parts[i].State == PartDone {
			continue
		}
		d.Parts[i].Rate = m.speed(now)
		if !m.waits && now.Sub(m.began) > settled {
			rates = append(rates, d.Parts[i].Rate)
		}
	}
	slices.Sort(rates)
	for i, m := range t.busy {
		p := &d.Parts[i]
		switch {
		case p.State == PartDone:
		case m.waits:
			p.State = PartWait
		case m.split && now.Sub(m.began) < fresh:
			p.State = PartNew
		case len(rates) > 1 && now.Sub(m.began) > settled && p.Rate < rates[len(rates)/2]/4:
			p.State = PartSlow
		default:
			p.State = PartRun
		}
	}
	slices.SortFunc(d.Parts, func(a, b Piece) int { return int(min(1, max(-1, a.From-b.From))) })
	return d
}

func Still(f File, parts int) Detail {
	d := Detail{Parts: make([]Piece, len(f.Parts))}
	for i, p := range f.Parts {
		d.Parts[i] = Piece{From: p.From, To: p.To, At: p.At, State: PartIdle}
		if p.To >= 0 && p.At >= p.To {
			d.Parts[i].State = PartDone
		}
	}
	small := Tuning{}.filled().SmallPart
	switch {
	case len(f.Parts) != 1:
	case FTP(f.URL):
		d.Why = "ftp"
	case !f.Ranged || !proven(f):
		d.Why = "server"
	case f.Size < 2*small:
		d.Why = "small"
	case parts == 1:
		d.Why = "one"
	}
	return d
}
