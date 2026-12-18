// Package quickxor implements QuickXorHash, the content hash OneDrive Personal reports for every file
// (item.file.hashes.quickXorHash, base64). Written from the published description of the algorithm:
// each input byte is XORed into a 160-bit circular register at bit position (index*11) mod 160, then the
// total length (64-bit little-endian) is XORed into the last 8 bytes of the 20-byte result.
package quickxor

import (
	"encoding/base64"
	"encoding/binary"
	"hash"
)

const (
	widthBits = 160
	shift     = 11
	// Size is the length of the digest in bytes.
	Size = widthBits / 8
	// BlockSize is the natural block size: one full turn of the register.
	BlockSize = widthBits
)

// Digest is a streaming QuickXorHash. The zero value is ready to use.
type Digest struct {
	cells  [3]uint64 // 64 + 64 + 32 bits used
	length uint64
	pos    int // bit position of the next byte, 0..159
}

var _ hash.Hash = (*Digest)(nil)

// New returns a new QuickXorHash digest.
func New() *Digest { return &Digest{} }

// Size returns the digest length in bytes (20).
func (d *Digest) Size() int { return Size }

// BlockSize returns 160: bytes that far apart land on the same bits.
func (d *Digest) BlockSize() int { return BlockSize }

// Reset clears the digest.
func (d *Digest) Reset() { *d = Digest{} }

// cellWidth is the number of used bits of cell i.
func cellWidth(i int) int {
	if i == len(Digest{}.cells)-1 {
		return widthBits - 64*(len(Digest{}.cells)-1)
	}
	return 64
}

// Write adds p to the hash. It never fails.
func (d *Digest) Write(p []byte) (int, error) {
	// Bytes p[i], p[i+160], p[i+320]… all land at the same bit position: fold them first, then place the
	// folded byte once. Only the first min(len, 160) positions are visited.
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

// place XORs byte b into the register at bit position pos, wrapping past bit 159 to bit 0.
func (d *Digest) place(b byte, pos int) {
	cell, off := pos/64, pos%64
	w := cellWidth(cell)
	d.cells[cell] ^= uint64(b) << off
	if off > w-8 { // the byte straddles the end of this cell: the high bits go to the next (or to cell 0)
		next := cell + 1
		if next == len(d.cells) {
			next = 0
		}
		d.cells[next] ^= uint64(b) >> (w - off)
	}
	if cell == len(d.cells)-1 { // keep the unused high 32 bits of the last cell clear
		d.cells[cell] &= 1<<w - 1
	}
}

// Sum appends the 20-byte digest of the data written so far to b, without changing the state.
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

// Base64 returns the digest as OneDrive reports it (standard base64 with padding).
func (d *Digest) Base64() string { return base64.StdEncoding.EncodeToString(d.Sum(nil)) }

// Sum returns the base64 QuickXorHash of data.
func Sum(data []byte) string {
	var d Digest
	d.Write(data)
	return d.Base64()
}
