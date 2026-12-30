package vault

import (
	"bytes"
	"errors"
	"image"
	"image/draw"
	"image/png"
	"io"
)

const thumbPixels = 120_000_000

var ErrNoThumb = errors.New("no smaller picture of this entry")

func Shrink(src *image.NRGBA, side int) *image.NRGBA {
	w, h := src.Rect.Dx(), src.Rect.Dy()
	if max(w, h) <= side {
		return src
	}
	tw, th := max(1, w*side/max(w, h)), max(1, h*side/max(w, h))
	out := image.NewNRGBA(image.Rect(0, 0, tw, th))
	for y := range th {
		y0, y1 := y*h/th, max(y*h/th+1, (y+1)*h/th)
		for x := range tw {
			x0, x1 := x*w/tw, max(x*w/tw+1, (x+1)*w/tw)
			var r, g, b, a uint64
			for sy := y0; sy < y1; sy++ {
				row := src.Pix[sy*src.Stride+x0*4 : sy*src.Stride+x1*4]
				for i := 0; i < len(row); i += 4 {
					o := uint64(row[i+3])
					r += uint64(row[i]) * o
					g += uint64(row[i+1]) * o
					b += uint64(row[i+2]) * o
					a += o
				}
			}
			i := out.PixOffset(x, y)
			if a > 0 {
				out.Pix[i], out.Pix[i+1], out.Pix[i+2] = uint8(r/a), uint8(g/a), uint8(b/a)
			}
			out.Pix[i+3] = uint8(a / uint64((y1-y0)*(x1-x0)))
		}
	}
	return out
}

func (v *Vault) Thumb(id int64, side int, w io.Writer) error {
	it, err := v.item(id)
	if err != nil {
		return err
	}
	if it.Width <= 0 || it.Height <= 0 || it.Width > thumbPixels/it.Height {
		return ErrNoThumb
	}
	var b bytes.Buffer
	if err := v.Get(id, &b); err != nil {
		return err
	}
	if max(it.Width, it.Height) <= side {
		_, err := w.Write(b.Bytes())
		return err
	}
	m, _, err := image.Decode(&b)
	if err != nil {
		return errors.Join(ErrNoThumb, err)
	}
	flat, ok := m.(*image.NRGBA)
	if !ok || flat.Rect.Min != (image.Point{}) {
		flat = image.NewNRGBA(image.Rect(0, 0, m.Bounds().Dx(), m.Bounds().Dy()))
		draw.Draw(flat, flat.Rect, m, m.Bounds().Min, draw.Src)
	}
	return png.Encode(w, Shrink(flat, side))
}
