package rescue

import (
	"strings"
	"unicode/utf8"

	"sell-login/internal/face"
)

const (
	ground = 0x111a23
	panel  = 0x1b2833
	edge   = 0x3a4d5e
	accent = 0x9ccbfb
	dark   = 0x0b2233
	light  = 0xe8eef3
	soft   = 0x9fb0c0
	alarm  = 0xffb4ab
	margin = 16
)

func (s *Screen) Draw(c *face.Canvas) {
	c.Zoom = 1
	if c.Height >= 1700 && c.Width >= 2400 {
		c.Zoom = 2
	}
	w, h := c.Width/c.Zoom, c.Height/c.Zoom
	c.Box(0, 0, w+1, h+1, ground)
	if s.Gone {
		return
	}
	if s.reading {
		s.drawLog(c, w, h)
		return
	}
	width := min(w-2*margin, 900)
	x, y := (w-width)/2, max((h-430)/2, margin)
	s.f.Text(c, x, y, face.Large, s.f.Fit(face.Large, s.w.Title, width), light)
	y += 58
	if s.Reason != "" {
		s.f.Text(c, x, y, face.Small, s.f.Fit(face.Small, s.w.Why+s.w.reason(s.Reason), width), soft)
	}
	y += 44
	rows := s.rows()
	y = s.buttons(c, x, y, width, rows[0], 1) + 26
	label, value := s.w.Password, string(s.field)
	if s.naming && s.phase == idle {
		label = s.w.User
	} else if s.phase == asking && s.prompt != "" {
		label = s.prompt
	}
	if !s.naming && s.hidden || s.phase == asking && s.hidden {
		value = strings.Repeat("•", utf8.RuneCount(s.field))
	}
	if s.who >= len(s.people) && !s.naming {
		label += " · " + s.named
	}
	s.f.Text(c, x, y, face.Small, s.f.Fit(face.Small, label, width), soft)
	y += 30
	line := uint32(edge)
	if s.at == 0 {
		line = accent
	}
	c.Round(x, y, width, 52, 14, line)
	c.Round(x+2, y+2, width-4, 48, 12, panel)
	for s.f.Width(face.Large, value) > width-44 {
		_, size := utf8.DecodeRuneInString(value)
		value = value[size:]
	}
	s.f.Text(c, x+18, y+5, face.Large, value, light)
	if s.at == 0 && s.phase != waiting {
		c.Box(x+20+s.f.Width(face.Large, value), y+12, 2, 28, accent)
	}
	y += 62
	text, colour := s.message, uint32(soft)
	if s.bad {
		colour = alarm
	}
	if text == "" && s.Caps {
		text = s.w.Caps
	}
	s.f.Text(c, x, y, face.Small, s.f.Fit(face.Small, text, width), colour)
	y = s.buttons(c, x, y+40, width, rows[1], 1+len(rows[0]))
	s.f.Text(c, x, y+20, face.Small, s.f.Fit(face.Small, s.w.More, width), edge*2-0x101010)
}

func (s *Screen) buttons(c *face.Canvas, x, y, width int, list []button, first int) int {
	left := x
	for i, b := range list {
		label := s.f.Fit(face.Small, b.label, width-40)
		w := s.f.Width(face.Small, label) + 36
		if left+w > x+width {
			left, y = x, y+50
		}
		chosen := b.id == "user" && i == s.who || b.id == "other" && s.who >= len(s.people)
		fill, ink := uint32(panel), uint32(light)
		if chosen {
			fill = edge
		}
		if s.at == first+i {
			fill, ink = accent, dark
		}
		c.Round(left, y, w, 40, 12, fill)
		s.f.Text(c, left+18, y+7, face.Small, label, ink)
		left += w + 10
	}
	return y + 40
}

func (s *Screen) drawLog(c *face.Canvas, w, h int) {
	s.f.Text(c, margin, margin, face.Small, s.w.Back, soft)
	step := face.Height(face.Small)
	for i, l := range s.log[min(s.scroll, len(s.log)):] {
		y := margin + step*(i+2)
		if y+step > h {
			return
		}
		s.f.Text(c, margin, y, face.Small, s.f.Fit(face.Small, l, w-2*margin), light)
	}
}
