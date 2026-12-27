package rescue

import "unicode/utf8"

var sequences = map[string]Key{
	"[A": Up, "[B": Down, "[C": Right, "[D": Left, "[Z": Previous, "[3~": Erase,
	"OA": Up, "OB": Down, "OC": Right, "OD": Left,
}

func Parse(b []byte) ([]Event, []byte) {
	var out []Event
	for len(b) > 0 {
		switch c := b[0]; {
		case c == 27:
			n := 1
			if len(b) > 1 && (b[1] == '[' || b[1] == 'O') {
				n = 2
				for n < len(b) && (b[n] < '@' || b[n] > '~' || b[n] == '[' && n == 2) {
					n++
				}
				if n == len(b) {
					return out, nil
				}
				n++
				if k, ok := sequences[string(b[1:n])]; ok {
					out = append(out, Event{Key: k})
				}
			} else {
				out = append(out, Event{Key: Escape})
			}
			b = b[n:]
		case c == '\r' || c == '\n':
			out, b = append(out, Event{Key: Enter}), b[1:]
		case c == '\t':
			out, b = append(out, Event{Key: Next}), b[1:]
		case c == 127 || c == 8:
			out, b = append(out, Event{Key: Erase}), b[1:]
		case c == 21:
			out, b = append(out, Event{Key: Clear}), b[1:]
		case c < ' ':
			b = b[1:]
		default:
			if !utf8.FullRune(b) {
				return out, append([]byte(nil), b...)
			}
			r, n := utf8.DecodeRune(b)
			if r != utf8.RuneError {
				out = append(out, Event{Key: Char, Rune: r})
			}
			b = b[n:]
		}
	}
	return out, nil
}
