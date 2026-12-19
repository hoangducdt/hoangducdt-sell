package quickxor

import (
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"math/rand/v2"
	"testing"
)

// reference is the definition, bit by bit and slowly: bit k of byte i goes to register bit (i*11+k) mod 160;
// then the length, little-endian, is XORed into bytes 12..19.
func reference(data []byte) string {
	var reg [Size]byte
	for i, b := range data {
		for k := 0; k < 8; k++ {
			if b>>k&1 == 1 {
				bit := (i*shift + k) % widthBits
				reg[bit/8] ^= 1 << (bit % 8)
			}
		}
	}
	var l [8]byte
	binary.LittleEndian.PutUint64(l[:], uint64(len(data)))
	for i := range l {
		reg[Size-8+i] ^= l[i]
	}
	return base64.StdEncoding.EncodeToString(reg[:])
}

func TestKnownVectors(t *testing.T) {
	for _, c := range []struct{ in, want string }{
		{"", "AAAAAAAAAAAAAAAAAAAAAAAAAAA="},             // 20 zero bytes
		{"J", "SgAAAAAAAAAAAAAAAQAAAAAAAAA="},            // 0x4A at bit 0, length 1 in byte 12
		{"\x01\x01", "AQgAAAAAAAAAAAAAAgAAAAAAAAA="},     // second byte at bit 11 = byte 1, bit 3
		{"\x00\x00\x00", "AAAAAAAAAAAAAAAAAwAAAAAAAAA="}, // zero bytes change only the length
	} {
		if got := Sum([]byte(c.in)); got != c.want {
			t.Errorf("Sum(%q) = %s, want %s", c.in, got, c.want)
		}
		if got := reference([]byte(c.in)); got != c.want {
			t.Errorf("reference(%q) = %s, want %s (the vector itself is wrong)", c.in, got, c.want)
		}
	}
}

func TestMatchesReference(t *testing.T) {
	r := rand.New(rand.NewPCG(1, 2))
	// lengths around the register width (160) and its multiples, where the folding and wrapping happen
	for _, n := range []int{1, 7, 8, 13, 14, 15, 159, 160, 161, 319, 320, 321, 1000, 4096, 65537} {
		data := make([]byte, n)
		for i := range data {
			data[i] = byte(r.Uint32())
		}
		if got, want := Sum(data), reference(data); got != want {
			t.Fatalf("len %d: %s, want %s", n, got, want)
		}
	}
}

func TestStreamingEqualsOneShot(t *testing.T) {
	r := rand.New(rand.NewPCG(3, 4))
	data := make([]byte, 10000)
	for i := range data {
		data[i] = byte(r.Uint32())
	}
	want := Sum(data)
	for _, chunk := range []int{1, 3, 11, 159, 160, 161, 333, 4096} {
		d := New()
		for off := 0; off < len(data); off += chunk {
			d.Write(data[off:min(off+chunk, len(data))])
		}
		if got := d.Base64(); got != want {
			t.Errorf("chunks of %d: %s, want %s", chunk, got, want)
		}
	}
}

func TestSumDoesNotChangeState(t *testing.T) {
	d := New()
	d.Write([]byte("hello "))
	first := d.Sum(nil)
	if again := d.Sum(nil); !bytes.Equal(first, again) {
		t.Fatal("Sum changed the state")
	}
	d.Write([]byte("world"))
	if got := d.Base64(); got != Sum([]byte("hello world")) {
		t.Fatalf("after Sum, Write went on wrong: %s", got)
	}
	d.Reset()
	if d.Base64() != Sum(nil) {
		t.Fatal("Reset did not clear")
	}
	if d.Size() != 20 || len(d.Sum([]byte{9})) != 21 {
		t.Fatal("Size / Sum append")
	}
}

func BenchmarkWrite(b *testing.B) {
	buf := make([]byte, 1<<20)
	b.SetBytes(int64(len(buf)))
	d := New()
	for b.Loop() {
		d.Write(buf)
	}
}
