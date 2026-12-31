package main

import (
	"bufio"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"strings"

	"sell-get/internal/fetch"
)

const longestMessage = 1 << 20

type wish struct {
	URL   string       `json:"url"`
	Name  string       `json:"name"`
	Visit fetch.Visit  `json:"visit"`
	Media *fetch.Media `json:"media"`
	Look  bool         `json:"look"`
}

type reply struct {
	OK    bool            `json:"ok"`
	Why   string          `json:"why,omitempty"`
	Found json.RawMessage `json:"found,omitempty"`
}

func hear(in io.Reader) ([]byte, error) {
	var n uint32
	if err := binary.Read(in, binary.LittleEndian, &n); err != nil {
		return nil, err
	}
	if n == 0 || n > longestMessage {
		return nil, errors.New("message size")
	}
	raw := make([]byte, n)
	_, err := io.ReadFull(in, raw)
	return raw, err
}

func answer(out io.Writer, r reply) error {
	raw, err := json.Marshal(r)
	if err != nil {
		return err
	}
	return errors.Join(binary.Write(out, binary.LittleEndian, uint32(len(raw))), func() error { _, err := out.Write(raw); return err }())
}

func grant(w wish) reply {
	if w.Media != nil {
		w.Media.Login = ""
	}
	c, err := dial()
	if err != nil {
		return reply{Why: "service"}
	}
	defer c.Close()
	op := "add"
	if w.Look {
		op = "look"
	}
	if err := json.NewEncoder(c).Encode(map[string]any{"op": op, "url": w.URL, "name": w.Name, "visit": w.Visit, "media": w.Media}); err != nil {
		return reply{Why: "service"}
	}
	in := bufio.NewReader(c)
	for {
		line, err := in.ReadBytes('\n')
		if err != nil {
			return reply{Why: "service"}
		}
		var a struct {
			Ev, Why, Trouble string
			Found            json.RawMessage
		}
		if json.Unmarshal(line, &a) != nil {
			continue
		}
		switch a.Ev {
		case "added":
			return reply{OK: true}
		case "looked":
			return reply{OK: a.Trouble == "", Why: a.Trouble, Found: a.Found}
		case "refused":
			return reply{Why: a.Why}
		}
	}
}

func browser(in io.Reader, out io.Writer) error {
	for {
		raw, err := hear(in)
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return err
		}
		var w wish
		r := reply{Why: "message"}
		if json.Unmarshal(raw, &w) == nil {
			if strings.TrimSpace(w.URL) == "" {
				r = reply{OK: true}
			} else {
				r = grant(w)
			}
		}
		if err := answer(out, r); err != nil {
			return err
		}
	}
}
