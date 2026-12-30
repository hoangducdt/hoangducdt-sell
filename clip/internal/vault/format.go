package vault

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
)

const (
	magic    = "SELLCLIP\x01"
	saltLen  = 32
	chunkLen = 1 << 20
	metaStep = 1024
	metaMax  = 1 << 20
	kindBody = 1
	kindMeta = 2
	tagLen   = 16
)

var ErrDamaged = errors.New("the entry is damaged")

type Meta struct {
	Size    int64    `json:"size"`
	Hash    string   `json:"hash,omitempty"`
	At      int64    `json:"at"`
	Mime    string   `json:"mime"`
	Width   int      `json:"w,omitempty"`
	Height  int      `json:"h,omitempty"`
	Preview string   `json:"preview"`
	Pinned  int64    `json:"pinned,omitempty"`
	Tags    []string `json:"tags,omitempty"`
}

func fileCipher(key, salt []byte) (cipher.AEAD, error) {
	k, err := hkdf.Key(sha256.New, key, salt, "sell-clip entry", 32)
	if err != nil {
		return nil, err
	}
	b, err := aes.NewCipher(k)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(b)
}

func nonce(kind byte, n uint64) []byte {
	b := make([]byte, 12)
	b[0] = kind
	binary.BigEndian.PutUint64(b[4:], n)
	return b
}

func writeEntry(w io.Writer, body io.Reader, key []byte, describe func(first []byte, size int64, hash string) Meta) (Meta, error) {
	head := append([]byte(magic), 0)
	var box cipher.AEAD
	if key != nil {
		head[len(head)-1] = 1
		salt := make([]byte, saltLen)
		_, _ = rand.Read(salt)
		var err error
		if box, err = fileCipher(key, salt); err != nil {
			return Meta{}, err
		}
		head = append(head, salt...)
	}
	if _, err := w.Write(head); err != nil {
		return Meta{}, err
	}
	sum := sha256.New()
	buf := make([]byte, chunkLen, chunkLen+tagLen)
	var first []byte
	var size int64
	for n := uint64(0); ; n++ {
		got, err := io.ReadFull(body, buf)
		if err != nil && err != io.EOF && err != io.ErrUnexpectedEOF {
			return Meta{}, err
		}
		if got > 0 {
			if n == 0 {
				first = append(first, buf[:got]...)
			}
			sum.Write(buf[:got])
			size += int64(got)
			out := buf[:got]
			if box != nil {
				out = box.Seal(buf[:0], nonce(kindBody, n), buf[:got], nil)
			}
			if _, err := w.Write(out); err != nil {
				return Meta{}, err
			}
		}
		if err != nil {
			break
		}
	}
	m := describe(first, size, hex.EncodeToString(sum.Sum(nil)))
	j, err := json.Marshal(m)
	if err != nil {
		return Meta{}, err
	}
	for len(j)%metaStep != 0 {
		j = append(j, ' ')
	}
	if box != nil {
		j = box.Seal(nil, nonce(kindMeta, 0), j, nil)
	}
	_, err = w.Write(binary.BigEndian.AppendUint32(j, uint32(len(j))))
	return m, err
}

type entry struct {
	f      *os.File
	box    cipher.AEAD
	start  int64
	Meta   Meta
	Sealed bool
}

func openEntry(path string, key func() ([]byte, error)) (*entry, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	e := &entry{f: f}
	if err := e.readMeta(key); err != nil {
		f.Close()
		return nil, err
	}
	return e, nil
}

func (e *entry) Close() error { return e.f.Close() }

func (e *entry) readMeta(key func() ([]byte, error)) error {
	fi, err := e.f.Stat()
	if err != nil {
		return err
	}
	head := make([]byte, len(magic)+1+saltLen)
	n, err := e.f.ReadAt(head, 0)
	if err != nil && err != io.EOF {
		return err
	}
	if n < len(magic)+1 || string(head[:len(magic)]) != magic || head[len(magic)] > 1 {
		return ErrDamaged
	}
	e.start = int64(len(magic) + 1)
	if head[len(magic)] == 1 {
		if n < len(head) {
			return ErrDamaged
		}
		e.Sealed = true
		e.start += saltLen
		k, err := key()
		if err != nil {
			return err
		}
		if e.box, err = fileCipher(k, head[len(magic)+1:]); err != nil {
			return err
		}
	}
	var tail [4]byte
	if fi.Size() < e.start+4 {
		return ErrDamaged
	}
	if _, err := e.f.ReadAt(tail[:], fi.Size()-4); err != nil {
		return err
	}
	l := int64(binary.BigEndian.Uint32(tail[:]))
	at := fi.Size() - 4 - l
	if l > metaMax || at < e.start {
		return ErrDamaged
	}
	j := make([]byte, l)
	if _, err := e.f.ReadAt(j, at); err != nil {
		return err
	}
	if e.box != nil {
		if j, err = e.box.Open(j[:0], nonce(kindMeta, 0), j, nil); err != nil {
			return ErrDamaged
		}
	}
	if json.Unmarshal(j, &e.Meta) != nil || e.Meta.Size < 0 || at-e.start != e.stored() {
		return ErrDamaged
	}
	return nil
}

func (e *entry) stored() int64 {
	if e.box == nil {
		return e.Meta.Size
	}
	return e.Meta.Size + (e.Meta.Size+chunkLen-1)/chunkLen*tagLen
}

func (e *entry) copyTo(w io.Writer) error {
	sum := sha256.New()
	buf := make([]byte, chunkLen+tagLen)
	in := io.NewSectionReader(e.f, e.start, e.stored())
	step := chunkLen
	if e.box != nil {
		step += tagLen
	}
	for n := uint64(0); ; n++ {
		got, err := io.ReadFull(in, buf[:step])
		if err == io.EOF {
			break
		}
		if err != nil && err != io.ErrUnexpectedEOF {
			return err
		}
		out := buf[:got]
		if e.box != nil {
			if out, err = e.box.Open(buf[:0], nonce(kindBody, n), out, nil); err != nil {
				return ErrDamaged
			}
		}
		sum.Write(out)
		if _, err := w.Write(out); err != nil {
			return err
		}
	}
	if hex.EncodeToString(sum.Sum(nil)) != e.Meta.Hash {
		return ErrDamaged
	}
	return nil
}
