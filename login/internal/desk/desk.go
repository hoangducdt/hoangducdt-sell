package desk

import "time"

type Phase int

const (
	Away Phase = iota
	Starting
	Shown
	Rescue
)

type Mode string

const (
	Full  Mode = "full"
	Basic Mode = "basic"
)

const (
	DrawLimit    = 20 * time.Second
	RescueRetry  = 10 * time.Second
	ShortSession = 5 * time.Second
	basicAfter   = 2
	rescueAfter  = 3
	SignInVT     = 1
)

type Action int

const (
	StartGreeter Action = iota
	StopGreeter
	StartRescue
	StopRescue
	WaitForDrawing
	WaitForRescue
)

type Login struct {
	ID    string
	User  string
	UID   uint32
	VT    uint32
	since time.Time
}

type Desk struct {
	Phase  Phase
	Fails  int
	Reason string
	Ended  string
	Wait   int
	logins map[string]Login
}

func New() *Desk { return &Desk{logins: map[string]Login{}} }

func (d *Desk) Mode() Mode {
	if d.Fails >= basicAfter {
		return Basic
	}
	return Full
}

func (d *Desk) Logins() map[string]Login { return d.logins }

func (d *Desk) Opened(l Login, now time.Time) {
	l.since = now
	d.logins[l.ID] = l
}

func (d *Desk) Need() []Action {
	if d.Phase != Away {
		return nil
	}
	return d.start()
}

func (d *Desk) Resume(vtInFront uint32) []Action {
	if len(d.logins) > 0 && vtInFront != SignInVT {
		return []Action{StopGreeter}
	}
	return append([]Action{StopGreeter}, d.Need()...)
}

func (d *Desk) start() []Action {
	d.Wait++
	if d.Fails >= rescueAfter {
		d.Phase = Rescue
		return []Action{StartRescue, WaitForRescue}
	}
	d.Phase = Starting
	return []Action{StartGreeter, WaitForDrawing}
}

func (d *Desk) Front(id string) []Action {
	if _, ok := d.logins[id]; !ok {
		return nil
	}
	was := d.Phase
	d.Phase, d.Fails, d.Reason, d.Ended = Away, 0, "", ""
	d.Wait++
	switch was {
	case Starting, Shown:
		return []Action{StopGreeter}
	case Rescue:
		return []Action{StopRescue}
	}
	return nil
}

func (d *Desk) Closed(id string, vtInFront uint32, now time.Time) []Action {
	l, ok := d.logins[id]
	if !ok {
		return nil
	}
	delete(d.logins, id)
	if now.Sub(l.since) < ShortSession {
		d.Ended = l.User
	}
	if l.VT != vtInFront && vtInFront != SignInVT && len(d.logins) > 0 {
		return nil
	}
	return d.Need()
}

func (d *Desk) Drawn() {
	if d.Phase == Starting {
		d.Phase = Shown
		d.Wait++
	}
}

func (d *Desk) Answered() {
	if d.Phase == Shown {
		d.Fails = 0
	}
}

func (d *Desk) Broken(why string) []Action {
	if d.Phase != Starting && d.Phase != Shown {
		return nil
	}
	d.Fails++
	d.Reason = why
	return append([]Action{StopGreeter}, d.start()...)
}

func (d *Desk) Retry() []Action {
	if d.Phase != Rescue {
		return nil
	}
	d.Fails, d.Reason = 0, ""
	return append([]Action{StopRescue}, d.start()...)
}

func (d *Desk) TimedOut(wait int) []Action {
	if wait != d.Wait {
		return nil
	}
	return d.Broken("the sign-in screen did not draw in time")
}

func (d *Desk) RescueFailed(wait int) []Action {
	if wait != d.Wait || d.Phase != Rescue {
		return nil
	}
	d.Fails = basicAfter
	return d.start()
}
