package face

import (
	"bytes"
	_ "embed"
	"fmt"
	"image"
	"image/png"
	"strings"
)

//go:embed glyphs.png
var sheetFile []byte

//go:embed glyphs.txt
var indexFile string

const (
	Small = 18
	Large = 30
	pad   = 2
)

type key struct {
	size int
	r    rune
}

type glyph struct{ x, y, step int }

type Face struct {
	sheet  *image.Paletted
	levels []uint8
	glyphs map[key]glyph
}

type Canvas struct {
	Pix           []byte
	Pitch         int
	Width, Height int
	Zoom          int
}

func Load() (*Face, error) {
	img, err := png.Decode(bytes.NewReader(sheetFile))
	if err != nil {
		return nil, err
	}
	sheet, ok := img.(*image.Paletted)
	if !ok {
		return nil, fmt.Errorf("glyphs.png has no palette")
	}
	f := &Face{sheet: sheet, glyphs: map[key]glyph{}}
	for _, c := range sheet.Palette {
		r, _, _, _ := c.RGBA()
		f.levels = append(f.levels, uint8(r>>8))
	}
	for l := range strings.Lines(indexFile) {
		var k key
		var g glyph
		if _, err := fmt.Sscan(l, &k.size, &k.r, &g.x, &g.y, &g.step); err != nil {
			return nil, err
		}
		f.glyphs[k] = g
	}
	return f, nil
}

func Height(size int) int { return (size*14 + 5) / 10 }

func (f *Face) Has(text string) bool {
	for _, r := range text {
		if _, ok := f.glyphs[key{Small, r}]; !ok {
			return false
		}
	}
	return true
}

func (f *Face) find(size int, r rune) glyph {
	if g, ok := f.glyphs[key{size, r}]; ok {
		return g
	}
	return f.glyphs[key{size, '?'}]
}

func (f *Face) Width(size int, text string) int {
	n := 0
	for _, r := range text {
		n += f.find(size, r).step
	}
	return n
}

func (f *Face) Fit(size int, text string, width int) string {
	if f.Width(size, text) <= width {
		return text
	}
	n, dots := 0, f.Width(size, "…")
	for i, r := range text {
		n += f.find(size, r).step
		if n+dots > width {
			return text[:i] + "…"
		}
	}
	return text
}

func (c *Canvas) set(x, y int, colour uint32, alpha uint8) {
	if x < 0 || y < 0 || x >= c.Width || y >= c.Height {
		return
	}
	at := y*c.Pitch + x*4
	for i := range 3 {
		new, old := int(colour>>(8*i)&0xff), int(c.Pix[at+i])
		c.Pix[at+i] = uint8(old + (new-old)*int(alpha)/255)
	}
}

func (c *Canvas) Box(x, y, w, h int, colour uint32) {
	z := c.Zoom
	for j := max(y*z, 0); j < min((y+h)*z, c.Height); j++ {
		for i := max(x*z, 0); i < min((x+w)*z, c.Width); i++ {
			at := j*c.Pitch + i*4
			c.Pix[at], c.Pix[at+1], c.Pix[at+2] = uint8(colour), uint8(colour>>8), uint8(colour>>16)
		}
	}
}

func (c *Canvas) Round(x, y, w, h, radius int, colour uint32) {
	for j := range h {
		in := 0
		if d := min(j, h-1-j); d < radius {
			for r := radius - d; in < radius && (radius-in)*(radius-in)+r*r > radius*radius; {
				in++
			}
		}
		c.Box(x+in, y+j, w-2*in, 1, colour)
	}
}

func (f *Face) Text(c *Canvas, x, y, size int, text string, colour uint32) {
	h := Height(size)
	for _, r := range text {
		g := f.find(size, r)
		for j := range h * c.Zoom {
			for i := range (g.step + 2*pad) * c.Zoom {
				if a := f.levels[f.sheet.ColorIndexAt(g.x+i/c.Zoom, g.y+j/c.Zoom)]; a > 0 {
					c.set((x-pad)*c.Zoom+i, y*c.Zoom+j, colour, a)
				}
			}
		}
		x += g.step
	}
}
