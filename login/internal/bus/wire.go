package bus

import (
	"encoding/binary"
	"errors"
	"fmt"
	"math"
	"sort"
	"unicode/utf8"
)

type Variant struct {
	Sig   string
	Value any
}

var errWire = errors.New("dbus: malformed data")

const (
	maxDepth   = 64
	maxMessage = 4 << 20
	maxFrame   = 128 << 20
)

func alignment(c byte) int {
	switch c {
	case 'n', 'q':
		return 2
	case 'b', 'i', 'u', 's', 'o', 'a':
		return 4
	case 'x', 't', 'd', '(', '{':
		return 8
	}
	return 1
}

func next(sig string) (string, string, error) {
	return nextAt(sig, 0)
}

func nextAt(sig string, depth int) (string, string, error) {
	if sig == "" || depth > maxDepth {
		return "", "", errWire
	}
	switch sig[0] {
	case 'y', 'b', 'n', 'q', 'i', 'u', 'x', 't', 'd', 's', 'o', 'g', 'v':
		return sig[:1], sig[1:], nil
	case 'a':
		one, _, err := nextAt(sig[1:], depth+1)
		return sig[:1+len(one)], sig[1+len(one):], err
	case '(', '{':
		end := byte(')')
		if sig[0] == '{' {
			end = '}'
		}
		rest, n := sig[1:], 0
		for rest != "" && rest[0] != end {
			var err error
			if _, rest, err = nextAt(rest, depth+1); err != nil {
				return "", "", err
			}
			n++
		}
		if rest == "" || n == 0 || sig[0] == '{' && n != 2 {
			return "", "", errWire
		}
		size := len(sig) - len(rest) + 1
		return sig[:size], sig[size:], nil
	}
	return "", "", errWire
}

type writer struct{ b []byte }

func (w *writer) align(n int) {
	for len(w.b)%n != 0 {
		w.b = append(w.b, 0)
	}
}

func (w *writer) u32(v uint32) {
	w.align(4)
	w.b = binary.LittleEndian.AppendUint32(w.b, v)
}

func (w *writer) str(s string) {
	w.u32(uint32(len(s)))
	w.b = append(append(w.b, s...), 0)
}

func mismatch(sig string, v any) error { return fmt.Errorf("dbus: %T does not fit %q", v, sig) }

func (w *writer) value(sig string, v any) error {
	switch sig[0] {
	case 'y':
		x, ok := v.(byte)
		if !ok {
			return mismatch(sig, v)
		}
		w.b = append(w.b, x)
	case 'b':
		x, ok := v.(bool)
		if !ok {
			return mismatch(sig, v)
		}
		n := uint32(0)
		if x {
			n = 1
		}
		w.u32(n)
	case 'u':
		x, ok := v.(uint32)
		if !ok {
			return mismatch(sig, v)
		}
		w.u32(x)
	case 'i':
		x, ok := v.(int32)
		if !ok {
			return mismatch(sig, v)
		}
		w.u32(uint32(x))
	case 't':
		x, ok := v.(uint64)
		if !ok {
			return mismatch(sig, v)
		}
		w.align(8)
		w.b = binary.LittleEndian.AppendUint64(w.b, x)
	case 's', 'o':
		x, ok := v.(string)
		if !ok {
			return mismatch(sig, v)
		}
		w.str(x)
	case 'g':
		x, ok := v.(string)
		if !ok || len(x) > 255 {
			return mismatch(sig, v)
		}
		w.b = append(append(append(w.b, byte(len(x))), x...), 0)
	case 'v':
		x, ok := v.(Variant)
		if !ok {
			return mismatch(sig, v)
		}
		if one, rest, err := next(x.Sig); err != nil || rest != "" || one != x.Sig {
			return errWire
		}
		if err := w.value("g", x.Sig); err != nil {
			return err
		}
		return w.value(x.Sig, x.Value)
	case 'a':
		return w.array(sig[1:], v)
	case '(':
		fields, ok := v.([]any)
		if !ok {
			return mismatch(sig, v)
		}
		w.align(8)
		return w.values(sig[1:len(sig)-1], fields)
	default:
		return mismatch(sig, v)
	}
	return nil
}

func (w *writer) array(of string, v any) error {
	w.u32(0)
	at := len(w.b) - 4
	w.align(alignment(of[0]))
	start := len(w.b)
	switch x := v.(type) {
	case []string:
		for _, s := range x {
			if err := w.value(of, s); err != nil {
				return err
			}
		}
	case []any:
		for _, s := range x {
			if err := w.value(of, s); err != nil {
				return err
			}
		}
	case map[string]Variant:
		if of != "{sv}" {
			return mismatch("a"+of, v)
		}
		keys := make([]string, 0, len(x))
		for k := range x {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys {
			w.align(8)
			w.str(k)
			if err := w.value("v", x[k]); err != nil {
				return err
			}
		}
	default:
		return mismatch("a"+of, v)
	}
	binary.LittleEndian.PutUint32(w.b[at:], uint32(len(w.b)-start))
	return nil
}

func (w *writer) values(sig string, args []any) error {
	for _, a := range args {
		one, rest, err := next(sig)
		if err != nil {
			return err
		}
		if err := w.value(one, a); err != nil {
			return err
		}
		sig = rest
	}
	if sig != "" {
		return errWire
	}
	return nil
}

type reader struct {
	b     []byte
	at    int
	order binary.ByteOrder
}

func (r *reader) align(n int) error {
	for r.at%n != 0 {
		if r.at >= len(r.b) || r.b[r.at] != 0 {
			return errWire
		}
		r.at++
	}
	return nil
}

func (r *reader) take(n int) ([]byte, error) {
	if n < 0 || n > len(r.b)-r.at {
		return nil, errWire
	}
	r.at += n
	return r.b[r.at-n : r.at], nil
}

func (r *reader) fixed(n int) ([]byte, error) {
	if err := r.align(n); err != nil {
		return nil, err
	}
	return r.take(n)
}

func (r *reader) text(n int) (string, error) {
	b, err := r.take(n)
	if err != nil {
		return "", err
	}
	end, err := r.take(1)
	if err != nil || end[0] != 0 || !utf8.Valid(b) {
		return "", errWire
	}
	return string(b), nil
}

func (r *reader) value(sig string, depth int) (any, error) {
	if depth > maxDepth {
		return nil, errWire
	}
	switch sig[0] {
	case 'y':
		b, err := r.take(1)
		if err != nil {
			return nil, err
		}
		return b[0], nil
	case 'n', 'q':
		b, err := r.fixed(2)
		if err != nil {
			return nil, err
		}
		if sig[0] == 'n' {
			return int16(r.order.Uint16(b)), nil
		}
		return r.order.Uint16(b), nil
	case 'b', 'i', 'u':
		b, err := r.fixed(4)
		if err != nil {
			return nil, err
		}
		n := r.order.Uint32(b)
		if sig[0] == 'i' {
			return int32(n), nil
		}
		if sig[0] == 'b' {
			if n > 1 {
				return nil, errWire
			}
			return n == 1, nil
		}
		return n, nil
	case 'x', 't', 'd':
		b, err := r.fixed(8)
		if err != nil {
			return nil, err
		}
		n := r.order.Uint64(b)
		if sig[0] == 'x' {
			return int64(n), nil
		}
		if sig[0] == 'd' {
			return math.Float64frombits(n), nil
		}
		return n, nil
	case 's', 'o':
		b, err := r.fixed(4)
		if err != nil {
			return nil, err
		}
		n := r.order.Uint32(b)
		if n > maxMessage {
			return nil, errWire
		}
		return r.text(int(n))
	case 'g':
		b, err := r.take(1)
		if err != nil {
			return nil, err
		}
		return r.text(int(b[0]))
	case 'v':
		s, err := r.value("g", depth+1)
		if err != nil {
			return nil, err
		}
		one, rest, err := next(s.(string))
		if err != nil || rest != "" {
			return nil, errWire
		}
		v, err := r.value(one, depth+1)
		return Variant{one, v}, err
	case 'a':
		return r.array(sig[1:], depth)
	case '(', '{':
		if err := r.align(8); err != nil {
			return nil, err
		}
		return r.values(sig[1:len(sig)-1], depth+1)
	}
	return nil, errWire
}

func (r *reader) array(of string, depth int) (any, error) {
	b, err := r.fixed(4)
	if err != nil {
		return nil, err
	}
	n := r.order.Uint32(b)
	if err := r.align(alignment(of[0])); err != nil {
		return nil, err
	}
	if n > maxMessage || int(n) > len(r.b)-r.at {
		return nil, errWire
	}
	end, out := r.at+int(n), []any{}
	for r.at < end {
		v, err := r.value(of, depth+1)
		if err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	if r.at != end {
		return nil, errWire
	}
	return out, nil
}

func (r *reader) values(sig string, depth int) ([]any, error) {
	out := []any{}
	for sig != "" {
		one, rest, err := next(sig)
		if err != nil {
			return nil, err
		}
		v, err := r.value(one, depth)
		if err != nil {
			return nil, err
		}
		out, sig = append(out, v), rest
	}
	return out, nil
}
