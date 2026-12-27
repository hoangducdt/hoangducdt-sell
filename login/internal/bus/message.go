package bus

import (
	"encoding/binary"
	"io"
)

const (
	kindCall = 1 + iota
	kindReturn
	kindError
	kindSignal
)

const (
	fieldPath = 1 + iota
	fieldInterface
	fieldMember
	fieldErrorName
	fieldReplySerial
	fieldDestination
	fieldSender
	fieldSignature
)

type Message struct {
	kind, flags       byte
	serial, reply     uint32
	Path, Interface   string
	Member, ErrorName string
	Destination       string
	Sender, Sig       string
	Body              []any
	unread            bool
}

func (m *Message) encode() ([]byte, error) {
	body := &writer{}
	if err := body.values(m.Sig, m.Body); err != nil {
		return nil, err
	}
	fields := []any{}
	add := func(code byte, sig string, v any, there bool) {
		if there {
			fields = append(fields, []any{code, Variant{sig, v}})
		}
	}
	add(fieldPath, "o", m.Path, m.Path != "")
	add(fieldInterface, "s", m.Interface, m.Interface != "")
	add(fieldMember, "s", m.Member, m.Member != "")
	add(fieldErrorName, "s", m.ErrorName, m.ErrorName != "")
	add(fieldReplySerial, "u", m.reply, m.reply != 0)
	add(fieldDestination, "s", m.Destination, m.Destination != "")
	add(fieldSignature, "g", m.Sig, m.Sig != "")
	w := &writer{b: []byte{'l', m.kind, m.flags, 1}}
	w.u32(uint32(len(body.b)))
	w.u32(m.serial)
	if err := w.array("(yv)", fields); err != nil {
		return nil, err
	}
	w.align(8)
	return append(w.b, body.b...), nil
}

func readMessage(in io.Reader) (*Message, error) {
	head := make([]byte, 16)
	if _, err := io.ReadFull(in, head); err != nil {
		return nil, err
	}
	var order binary.ByteOrder = binary.LittleEndian
	if head[0] == 'B' {
		order = binary.BigEndian
	} else if head[0] != 'l' {
		return nil, errWire
	}
	size, fields := order.Uint32(head[4:]), order.Uint32(head[12:])
	padded := (int64(fields) + 7) &^ 7
	if head[3] != 1 || padded+int64(size) > maxFrame {
		return nil, errWire
	}
	m := &Message{kind: head[1], flags: head[2], serial: order.Uint32(head[8:])}
	if fields > maxMessage {
		return &Message{unread: true}, skip(in, padded+int64(size))
	}
	names := make([]byte, padded)
	if _, err := io.ReadFull(in, names); err != nil {
		return nil, err
	}
	if err := m.header(append(head, names[:fields]...), order); err != nil {
		return &Message{unread: true}, skip(in, int64(size))
	}
	if size > maxMessage {
		m.unread = true
		return m, skip(in, int64(size))
	}
	body := make([]byte, size)
	if _, err := io.ReadFull(in, body); err != nil {
		return nil, err
	}
	b := &reader{b: body, order: order}
	values, err := b.values(m.Sig, 0)
	if err != nil || b.at != len(b.b) {
		m.unread = true
		return m, nil
	}
	m.Body = values
	return m, nil
}

func skip(in io.Reader, n int64) error {
	_, err := io.CopyN(io.Discard, in, n)
	return err
}

func (m *Message) header(b []byte, order binary.ByteOrder) error {
	r := &reader{b: b, at: 12, order: order}
	list, err := r.array("(yv)", 0)
	if err != nil {
		return err
	}
	for _, f := range list.([]any) {
		pair := f.([]any)
		v := pair[1].(Variant)
		s, isText := v.Value.(string)
		n, isNumber := v.Value.(uint32)
		target := map[byte]*string{fieldPath: &m.Path, fieldInterface: &m.Interface, fieldMember: &m.Member, fieldErrorName: &m.ErrorName,
			fieldDestination: &m.Destination, fieldSender: &m.Sender, fieldSignature: &m.Sig}[pair[0].(byte)]
		switch {
		case target != nil && isText:
			*target = s
		case pair[0].(byte) == fieldReplySerial && isNumber:
			m.reply = n
		case target != nil || pair[0].(byte) == fieldReplySerial:
			return errWire
		}
	}
	return nil
}
