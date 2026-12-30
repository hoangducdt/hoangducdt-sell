package rescue

import (
	"strings"
	"unicode/utf8"

	"sell-login/internal/face"
)

const (
	SafeSession = "sell-safe"
	LogSession  = ":log"
	maxAnswer   = 512
	maxLog      = 500
)

type Person struct{ Name, Full string }

type Key int

const (
	Char Key = iota
	Enter
	Erase
	Clear
	Escape
	Left
	Right
	Up
	Down
	Next
	Previous
)

type Event struct {
	Key  Key
	Rune rune
}

type Do struct {
	Open          bool
	User, Session string
	Send          [][]byte
	Close         bool
	Retry         bool
	Power         string
}

type phase int

const (
	idle phase = iota
	waiting
	asking
)

type button struct{ id, label string }

type Screen struct {
	Reason   string
	CanRetry bool
	Caps     bool

	w       *words
	f       *face.Face
	people  []Person
	usual   map[string]string
	first   string
	who     int
	named   string
	naming  bool
	at      int
	field   []byte
	phase   phase
	kept    []byte
	prompt  string
	hidden  bool
	message string
	bad     bool
	log     []string
	reading bool
	scroll  int
	Gone    bool
}

func New(f *face.Face, language string, people []Person, last string, usual map[string]string, first string) *Screen {
	w, ok := languages[language]
	if !ok {
		w = languages["en"]
	}
	s := &Screen{w: w, f: f, people: people, usual: usual, first: first, hidden: true}
	for i, p := range people {
		if p.Name == last {
			s.who = i
		}
	}
	s.naming = len(people) == 0
	return s
}

func (s *Screen) user() string {
	if s.who < len(s.people) {
		return s.people[s.who].Name
	}
	return s.named
}

func (s *Screen) session() string {
	if v := s.usual[s.user()]; v != "" {
		return v
	}
	return s.first
}

func (s *Screen) rows() [2][]button {
	var top, bottom []button
	for _, p := range s.people {
		label := p.Full
		if label == "" || !s.f.Has(label) {
			label = p.Name
		}
		top = append(top, button{"user", label})
	}
	top = append(top, button{"other", s.w.Other})
	bottom = append(bottom, button{"enter", s.w.Enter}, button{"safe", s.w.Safe}, button{"log", s.w.Log})
	if s.CanRetry {
		bottom = append(bottom, button{"retry", s.w.Retry})
	}
	bottom = append(bottom, button{"reboot", s.w.Restart}, button{"off", s.w.Off})
	return [2][]button{top, bottom}
}

func (s *Screen) empty() {
	clear(s.field)
	s.field = s.field[:0]
}

func (s *Screen) Say(text string) { s.say(text, true) }

func (s *Screen) say(text string, bad bool) { s.message, s.bad = text, bad }

func (s *Screen) Press(e Event) Do {
	if s.reading {
		switch e.Key {
		case Up:
			s.scroll = max(s.scroll-3, 0)
		case Down:
			s.scroll = min(s.scroll+3, max(len(s.log)-1, 0))
		case Escape, Enter:
			s.reading, s.log = false, nil
		}
		return Do{}
	}
	rows := s.rows()
	count := len(rows[0]) + len(rows[1])
	switch e.Key {
	case Char:
		if s.phase != waiting && len(s.field)+utf8.RuneLen(e.Rune) <= maxAnswer && e.Rune >= ' ' && e.Rune != 127 {
			s.at = 0
			s.field = utf8.AppendRune(s.room(), e.Rune)
		}
	case Erase:
		if n := len(s.field); n > 0 {
			_, size := utf8.DecodeLastRune(s.field)
			clear(s.field[n-size:])
			s.field = s.field[:n-size]
		}
	case Clear:
		s.empty()
	case Escape:
		if len(s.field) > 0 || s.phase == idle {
			s.empty()
			return Do{}
		}
		s.phase, s.prompt = idle, ""
		s.wipe()
		return Do{Close: true}
	case Next, Right, Down:
		s.at = (s.at + 1) % (count + 1)
	case Previous, Left, Up:
		s.at = (s.at + count) % (count + 1)
	case Enter:
		return s.enter(rows)
	}
	return Do{}
}

func (s *Screen) room() []byte {
	if cap(s.field) < maxAnswer {
		s.field = append(make([]byte, 0, maxAnswer), s.field...)
	}
	return s.field
}

func (s *Screen) wipe() {
	clear(s.kept)
	s.kept = nil
}

func (s *Screen) enter(rows [2][]button) Do {
	if s.at == 0 {
		return s.submit(s.session())
	}
	i := s.at - 1
	if i < len(rows[0]) {
		if s.phase != idle {
			return Do{}
		}
		s.empty()
		s.who, s.at, s.naming = i, 0, i >= len(s.people)
		s.say("", false)
		return Do{}
	}
	switch rows[1][i-len(rows[0])].id {
	case "enter":
		return s.submit(s.session())
	case "safe":
		return s.submit(SafeSession)
	case "log":
		return s.submit(LogSession)
	case "retry":
		return Do{Retry: true}
	case "reboot":
		return Do{Power: "Reboot"}
	case "off":
		return Do{Power: "PowerOff"}
	}
	return Do{}
}

func (s *Screen) submit(session string) Do {
	s.at = 0
	switch {
	case s.phase == waiting:
		return Do{}
	case s.phase == asking:
		answer := append(append(make([]byte, 0, len(s.field)+1), s.field...), '\n')
		s.empty()
		s.phase, s.prompt = waiting, ""
		return Do{Send: [][]byte{answer}}
	case s.naming:
		if len(s.field) > 0 {
			s.named, s.naming = string(s.field), false
			s.empty()
		}
		return Do{}
	}
	s.kept = append(append(make([]byte, 0, len(s.field)+1), s.field...), '\n')
	s.empty()
	s.phase, s.log = waiting, nil
	s.say(s.w.Checking, false)
	return Do{Open: true, User: s.user(), Session: session}
}

func (s *Screen) Heard(line string) Do {
	if s.phase == idle {
		return Do{}
	}
	kind, rest, _ := strings.Cut(line, " ")
	switch kind {
	case "secret", "ask":
		if kind == "secret" && s.kept != nil {
			answer := s.kept
			s.kept = nil
			return Do{Send: [][]byte{answer}}
		}
		s.phase, s.prompt, s.hidden = asking, strings.TrimSpace(rest), kind == "secret"
		s.say("", false)
	case "info", "error":
		s.say(rest, kind == "error")
	case "log":
		if len(s.log) < maxLog {
			s.log = append(s.log, rest)
		}
	case "done":
		s.end("", false)
		if s.log != nil {
			s.reading, s.scroll = true, max(len(s.log)-20, 0)
		} else {
			s.Gone = true
		}
		return Do{Close: true}
	case "failed":
		text := s.w.reason(rest)
		if rest == "Authentication failure" || rest == "unknown user" || rest == "bad user name" {
			text = s.w.Wrong
			if len(s.people) == 0 || s.who >= len(s.people) {
				s.naming = true
			}
		}
		if s.bad && s.message != "" && rest == "Authentication failure" {
			text = s.message
		}
		s.end(text, true)
		return Do{Close: true}
	}
	return Do{}
}

func (s *Screen) end(text string, bad bool) {
	s.phase, s.prompt, s.hidden = idle, "", true
	s.wipe()
	s.say(text, bad)
}

func (s *Screen) Lost() {
	if s.phase != idle {
		s.end(s.w.NoAnswer, true)
	}
}
