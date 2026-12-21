package quickxor

import (
	"encoding/base64"
	"encoding/binary"
	"hash"
)

const (
	widthBits = 160
	shift     = 11
	Size      = widthBits / 8
	BlockSize = widthBits
)

type Digest struct {
	cells  [3]uint64
	length uint64
	pos    int
}

var _ hash.Hash = (*Digest)(nil)

func New() *Digest { return &Digest{} }

func (d *Digest) Size() int { return Size }

func (d *Digest) BlockSize() int { return BlockSize }

func (d *Digest) Reset() { *d = Digest{} }

func cellWidth(i int) int {
	if i == len(Digest{}.cells)-1 {
		return widthBits - 64*(len(Digest{}.cells)-1)
	}
	return 64
}

func (d *Digest) Write(p []byte) (int, error) {
	n := min(len(p), widthBits)
	pos := d.pos
	for i := 0; i < n; i++ {
		var b byte
		for j := i; j < len(p); j += widthBits {
			b ^= p[j]
		}
		d.place(b, pos)
		pos += shift
		if pos >= widthBits {
			pos -= widthBits
		}
	}
	d.pos = (d.pos + shift*(len(p)%widthBits)) % widthBits
	d.length += uint64(len(p))
	return len(p), nil
}

func (d *Digest) place(b byte, pos int) {
	cell, off := pos/64, pos%64
	w := cellWidth(cell)
	d.cells[cell] ^= uint64(b) << off
	if off > w-8 {
		next := cell + 1
		if next == len(d.cells) {
			next = 0
		}
		d.cells[next] ^= uint64(b) >> (w - off)
	}
	if cell == len(d.cells)-1 {
		d.cells[cell] &= 1<<w - 1
	}
}

func (d *Digest) Sum(b []byte) []byte {
	var out [24]byte
	for i, c := range d.cells {
		binary.LittleEndian.PutUint64(out[i*8:], c)
	}
	var l [8]byte
	binary.LittleEndian.PutUint64(l[:], d.length)
	for i := range l {
		out[Size-8+i] ^= l[i]
	}
	return append(b, out[:Size]...)
}

func (d *Digest) Base64() string { return base64.StdEncoding.EncodeToString(d.Sum(nil)) }

func Sum(data []byte) string {
	var d Digest
	d.Write(data)
	return d.Base64()
}
