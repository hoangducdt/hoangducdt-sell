package listing

import (
	"bytes"
	"strings"

	"golang.org/x/text/collate"
)

type naturalPart struct {
	text   []byte
	digits string
	number bool
}

type naturalKey struct {
	parts  []naturalPart
	zeros  int
	folded []byte
	name   string
}

func isDigit(b byte) bool { return b >= '0' && b <= '9' }

func keyOf(c *collate.Collator, buf *collate.Buffer, name string) naturalKey {
	k := naturalKey{name: name, folded: bytes.Clone(c.KeyFromString(buf, name))}
	for i := 0; i < len(name); {
		j := i
		number := isDigit(name[i])
		for j < len(name) && isDigit(name[j]) == number {
			j++
		}
		if number {
			trimmed := strings.TrimLeft(name[i:j], "0")
			k.zeros += j - i - len(trimmed)
			k.parts = append(k.parts, naturalPart{digits: trimmed, number: true})
		} else {
			k.parts = append(k.parts, naturalPart{text: bytes.Clone(c.KeyFromString(buf, name[i:j]))})
		}
		buf.Reset()
		i = j
	}
	return k
}

func comparePart(a, b naturalPart) int {
	switch {
	case a.number && b.number:
		if len(a.digits) != len(b.digits) {
			return len(a.digits) - len(b.digits)
		}
		return strings.Compare(a.digits, b.digits)
	case a.number:
		return -1
	case b.number:
		return 1
	}
	return bytes.Compare(a.text, b.text)
}

func (a naturalKey) less(b naturalKey) bool {
	for i := 0; i < len(a.parts) && i < len(b.parts); i++ {
		if d := comparePart(a.parts[i], b.parts[i]); d != 0 {
			return d < 0
		}
	}
	if len(a.parts) != len(b.parts) {
		return len(a.parts) < len(b.parts)
	}
	if a.zeros != b.zeros {
		return a.zeros < b.zeros
	}
	if d := bytes.Compare(a.folded, b.folded); d != 0 {
		return d < 0
	}
	return a.name < b.name
}
