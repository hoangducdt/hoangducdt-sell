package main

import (
	"bufio"
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"sell-clip/internal/keyring"
	"sell-clip/internal/vault"
)

const (
	exitError    = 1
	exitLocked   = 2
	exitFormat   = 3
	exitLost     = 4
	exitTooBig   = 5
	exitNotFound = 6
	exitDamaged  = 7
	exitUsage    = 64
)

const exportHeader = "hoangducdt-clipboard 1"

var (
	errUsage  = errors.New("usage: sell-clip store|replace ID|list|get ID|thumb ID|delete ID|undelete ID|forget|pin ID|unpin ID|tag ID [TAG…]|clear|reset|seal|unseal|unlock|status|export FILE|import FILE|import-cliphist")
	errFormat = errors.New("not an exported clipboard history")
)

func code(err error) int {
	for _, c := range []struct {
		err  error
		code int
	}{
		{errUsage, exitUsage}, {errFormat, exitFormat}, {keyring.ErrLocked, exitLocked}, {keyring.ErrLost, exitLost},
		{vault.ErrTooBig, exitTooBig}, {vault.ErrNotFound, exitNotFound}, {vault.ErrDamaged, exitDamaged},
	} {
		if errors.Is(err, c.err) {
			return c.code
		}
	}
	return exitError
}

func stateDir() string {
	d := os.Getenv("XDG_STATE_HOME")
	if !filepath.IsAbs(d) {
		d = filepath.Join(os.Getenv("HOME"), ".local/state")
	}
	return filepath.Join(d, "hoangducdt", "clip")
}

type options struct {
	dir, skip, to, pins, tags string
	limits                    vault.Limits
	ask, noAsk, now, all      bool
	hours                     float64
	pinText, side             int
}

func run(args []string, in io.Reader, out io.Writer) error {
	if len(args) == 0 {
		return errUsage
	}
	var o options
	op := args[0]
	fs := flag.NewFlagSet(op, flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	fs.StringVar(&o.dir, "dir", stateDir(), "")
	fs.IntVar(&o.limits.Items, "max-items", 0, "")
	fs.Int64Var(&o.limits.ItemBytes, "max-item-bytes", 0, "")
	fs.Int64Var(&o.limits.Bytes, "max-bytes", 0, "")
	fs.BoolVar(&o.ask, "ask", false, "")
	fs.BoolVar(&o.noAsk, "no-ask", false, "")
	switch op {
	case "store":
		fs.StringVar(&o.skip, "skip-if", "", "")
	case "list":
		fs.IntVar(&o.pinText, "pin-text", 0, "")
	case "get", "thumb":
		fs.StringVar(&o.to, "to", "", "")
		fs.IntVar(&o.side, "side", 512, "")
	case "delete":
		fs.BoolVar(&o.now, "now", false, "")
	case "clear":
		fs.BoolVar(&o.all, "all", false, "")
		fs.Float64Var(&o.hours, "older-than-hours", 0, "")
	case "import-cliphist":
		fs.StringVar(&o.pins, "pins", "", "")
		fs.StringVar(&o.tags, "tags", "", "")
	}
	if fs.Parse(args[1:]) != nil {
		return errUsage
	}
	rest := fs.Args()
	want := map[string]int{"replace": 1, "get": 1, "thumb": 1, "delete": 1, "undelete": 1, "pin": 1, "unpin": 1, "export": 1, "import": 1,
		"store": 0, "list": 0, "forget": 0, "clear": 0, "reset": 0, "seal": 0, "unseal": 0, "unlock": 0, "status": 0, "import-cliphist": 0}
	if n, ok := want[op]; op == "tag" && len(rest) == 0 || op != "tag" && (!ok || len(rest) != n) {
		return errUsage
	}
	if op == "store" && (!worthKeeping(os.Getenv("CLIPBOARD_STATE")) || exists(o.skip)) {
		return nil
	}
	v, err := vault.Open(o.dir, keyring.SecretTool{Ask: !o.noAsk && (o.ask || op == "unlock" || op == "seal" || op == "unseal")}, o.limits)
	if err != nil {
		return err
	}
	var id int64
	switch op {
	case "replace", "get", "thumb", "delete", "undelete", "pin", "unpin", "tag":
		if op == "get" && rest[0] == "newest" {
			if id, err = v.Newest(); err != nil {
				return err
			}
		} else if id, err = strconv.ParseInt(rest[0], 10, 64); err != nil || id <= 0 {
			return errUsage
		}
	}
	show := func(x any) error { return json.NewEncoder(out).Encode(x) }
	switch op {
	case "store", "replace":
		var made int64
		if op == "store" {
			made, err = v.Store(in)
		} else {
			made, err = v.Replace(id, in)
		}
		if errors.Is(err, vault.ErrEmpty) {
			return nil
		}
		if err == nil {
			_, err = fmt.Fprintln(out, made)
		}
		return err
	case "list":
		return list(v, out, o.pinText)
	case "get":
		return give(o.to, out, func(w io.Writer) error { return v.Get(id, w) })
	case "thumb":
		if o.side < 16 || o.side > 4096 {
			return errUsage
		}
		return give(o.to, out, func(w io.Writer) error { return v.Thumb(id, o.side, w) })
	case "delete":
		return v.Delete(id, o.now)
	case "undelete":
		return v.Undelete(id)
	case "forget":
		return v.Forget(in)
	case "pin":
		return v.Mark(id, func(m *vault.Meta) { m.Pinned = time.Now().UnixMilli() })
	case "unpin":
		return v.Mark(id, func(m *vault.Meta) { m.Pinned = 0 })
	case "tag":
		return v.Mark(id, func(m *vault.Meta) { m.Tags = rest[1:] })
	case "clear":
		var before time.Time
		if o.hours > 0 {
			before = time.Now().Add(-time.Duration(o.hours * float64(time.Hour)))
		}
		return v.Clear(before, o.all)
	case "reset":
		return v.Reset()
	case "seal":
		return v.Seal()
	case "unseal":
		return v.Unseal()
	case "unlock":
		return v.Unlock()
	case "status":
		sealed, err := v.Sealed()
		if err != nil {
			return err
		}
		return show(map[string]any{"sealed": sealed})
	case "export":
		n, err := export(v, rest[0])
		if err != nil {
			return err
		}
		return show(map[string]any{"count": n})
	case "import":
		r, err := importFile(v, rest[0])
		if err != nil {
			return err
		}
		return show(r)
	case "import-cliphist":
		r, err := importCliphist(v, o.pins, o.tags)
		if err != nil {
			return err
		}
		return show(r)
	}
	return errUsage
}

func worthKeeping(clipboard string) bool {
	return clipboard != "sensitive" && clipboard != "nil" && clipboard != "clear"
}

func exists(p string) bool {
	if p == "" {
		return false
	}
	_, err := os.Lstat(p)
	return err == nil
}

type row struct {
	vault.Item
	Text string `json:"text,omitempty"`
}

func list(v *vault.Vault, out io.Writer, pinText int) error {
	items, damaged, err := v.List()
	if err != nil {
		return err
	}
	w := bufio.NewWriter(out)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	for _, it := range items {
		it.Hash = ""
		r := row{Item: it}
		if it.Pinned > 0 && pinText > 0 && it.Mime == "text/plain" {
			var b bytes.Buffer
			if err := v.Get(it.ID, &b); err == nil {
				r.Text = string([]rune(b.String())[:min(pinText, utf8.RuneCount(b.Bytes()))])
			}
		}
		if err := enc.Encode(r); err != nil {
			return err
		}
	}
	if damaged > 0 {
		if err := enc.Encode(map[string]int{"damaged": damaged}); err != nil {
			return err
		}
	}
	return w.Flush()
}

func writeFile(to string, fill func(io.Writer) error) error {
	if err := os.MkdirAll(filepath.Dir(to), 0o700); err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(to), ".sell-clip-*")
	if err != nil {
		return err
	}
	err = errors.Join(fill(f), f.Close())
	if err == nil {
		err = os.Rename(f.Name(), to)
	}
	if err != nil {
		_ = os.Remove(f.Name())
	}
	return err
}

func give(to string, out io.Writer, fill func(io.Writer) error) error {
	if to == "" {
		return fill(out)
	}
	return writeFile(to, fill)
}

func export(v *vault.Vault, to string) (n int, err error) {
	items, _, err := v.List()
	if err != nil {
		return 0, err
	}
	return n, writeFile(to, func(w io.Writer) error {
		if _, err := fmt.Fprintln(w, exportHeader); err != nil {
			return err
		}
		for _, it := range items {
			if it.Mime != "text/plain" {
				continue
			}
			var b bytes.Buffer
			err := v.Get(it.ID, &b)
			if errors.Is(err, vault.ErrNotFound) || errors.Is(err, vault.ErrDamaged) {
				continue
			}
			if err != nil {
				return err
			}
			if _, err := fmt.Fprintln(w, base64.StdEncoding.EncodeToString(b.Bytes())); err != nil {
				return err
			}
			n++
		}
		return nil
	})
}

func importFile(v *vault.Vault, from string) (vault.Imported, error) {
	f, err := os.Open(from)
	if err != nil {
		return vault.Imported{}, err
	}
	defer f.Close()
	r := bufio.NewReader(f)
	head := make([]byte, len(exportHeader)+1)
	if _, err := io.ReadFull(r, head); err != nil || string(head) != exportHeader+"\n" {
		return vault.Imported{}, errFormat
	}
	most := base64.StdEncoding.EncodedLen(int(v.Limits.ItemBytes)) + 2
	return v.Import(func(yield func(vault.Incoming, error) bool) {
		for {
			line, over, err := readLine(r, most)
			if over && !yield(vault.Incoming{TooBig: true}, nil) {
				return
			}
			if b, e := base64.StdEncoding.DecodeString(strings.TrimSpace(string(line))); e == nil && len(b) > 0 && !yield(vault.Incoming{Body: b}, nil) {
				return
			}
			if err == io.EOF {
				return
			}
			if err != nil {
				yield(vault.Incoming{}, err)
				return
			}
		}
	})
}

func readLine(r *bufio.Reader, most int) ([]byte, bool, error) {
	var line []byte
	over := false
	for {
		part, err := r.ReadSlice('\n')
		if !over && len(line)+len(part) > most {
			over, line = true, nil
		}
		if !over {
			line = append(line, part...)
		}
		if err != bufio.ErrBufferFull {
			return line, over, err
		}
	}
}

func tagKey(preview string) string {
	h := uint32(0x811c9dc5)
	for _, b := range []byte(preview) {
		h = (h ^ uint32(b)) * 0x01000193
	}
	return fmt.Sprintf("%08x", h)
}

func readJSON(p string, to any) error {
	if p == "" {
		return nil
	}
	b, err := os.ReadFile(p)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	return json.Unmarshal(b, to)
}

func importCliphist(v *vault.Vault, pinsFile, tagsFile string) (vault.Imported, error) {
	var pins []struct {
		Text string  `json:"text"`
		At   float64 `json:"at"`
	}
	tags := map[string][]string{}
	if err := errors.Join(readJSON(pinsFile, &pins), readJSON(tagsFile, &tags)); err != nil {
		return vault.Imported{}, err
	}
	lines, err := exec.Command("cliphist", "list").Output()
	if err != nil {
		return vault.Imported{}, fmt.Errorf("cliphist list: %w", err)
	}
	return v.Import(func(yield func(vault.Incoming, error) bool) {
		for line := range strings.Lines(string(lines)) {
			id, preview, ok := strings.Cut(strings.TrimSuffix(line, "\n"), "\t")
			if !ok {
				continue
			}
			cmd := exec.Command("cliphist", "decode")
			cmd.Stdin = strings.NewReader(id + "\t")
			body, err := cmd.Output()
			if err != nil {
				yield(vault.Incoming{}, fmt.Errorf("cliphist decode %s: %w", id, err))
				return
			}
			in := vault.Incoming{Body: body, Tags: tags[tagKey(preview)]}
			for _, p := range pins {
				if p.Text == string(body) {
					in.Pinned = max(1, int64(p.At))
				}
			}
			if !yield(in, nil) {
				return
			}
		}
		for i, p := range slices.Backward(pins) {
			in := vault.Incoming{Body: []byte(p.Text), Pinned: max(int64(len(pins)-i), int64(p.At)), Tags: tags[tagKey(vault.Preview([]byte(p.Text)))]}
			if !yield(in, nil) {
				return
			}
		}
	})
}

func main() {
	if err := run(os.Args[1:], os.Stdin, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "sell-clip:", err)
		os.Exit(code(err))
	}
}
