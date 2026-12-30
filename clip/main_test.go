package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"sell-clip/internal/keyring"
	"sell-clip/internal/vault"
)

const fakeSecretTool = `#!/bin/sh
f="$RING/key"
[ -e "$RING/broken" ] && { echo "no secret service" >&2; exit 1; }
case $1 in
store) cat > "$f" ;;
lookup) echo asked >> "$RING/asked"; [ -e "$RING/locked" ] && exit 1; [ -e "$f" ] || exit 1; cat "$f" ;;
clear) rm -f "$f" ;;
esac
`

const fakeBusctl = `#!/bin/sh
if [ -e "$RING/locked" ]; then echo "b true"; else echo "b false"; fi
`

const fakeCliphist = `#!/bin/sh
case $1 in
list) printf '3\tthree words\n2\t[[ binary data 4 B png 1x1 ]]\n1\tone\n' ;;
decode) read -r id; case $id in 3) printf 'three  words' ;; 2) printf 'a\000b\001' ;; 1) printf one ;; esac ;;
esac
`

func rig(t *testing.T) string {
	t.Helper()
	d := t.TempDir()
	for name, s := range map[string]string{"secret-tool": fakeSecretTool, "busctl": fakeBusctl, "cliphist": fakeCliphist} {
		if err := os.WriteFile(filepath.Join(d, name), []byte(s), 0o700); err != nil {
			t.Fatal(err)
		}
	}
	t.Setenv("PATH", d+":"+os.Getenv("PATH"))
	t.Setenv("RING", d)
	t.Setenv("XDG_STATE_HOME", filepath.Join(d, "state"))
	t.Setenv("CLIPBOARD_STATE", "data")
	return d
}

func call(t *testing.T, in string, args ...string) string {
	t.Helper()
	var out bytes.Buffer
	if err := run(args, strings.NewReader(in), &out); err != nil {
		t.Fatalf("%v: %v", args, err)
	}
	return out.String()
}

func fails(t *testing.T, want int, in string, args ...string) {
	t.Helper()
	var out bytes.Buffer
	if err := run(args, strings.NewReader(in), &out); err == nil || code(err) != want {
		t.Fatalf("%v: %v, want code %d", args, err, want)
	}
}

func rows(t *testing.T) []vault.Item {
	t.Helper()
	var out []vault.Item
	for l := range strings.Lines(call(t, "", "list")) {
		var it vault.Item
		if err := json.Unmarshal([]byte(l), &it); err != nil {
			t.Fatal(err)
		}
		out = append(out, it)
	}
	return out
}

func TestCommands(t *testing.T) {
	rig(t)
	call(t, "", "seal")
	if s := call(t, "", "status"); s != "{\"sealed\":true}\n" {
		t.Fatal(s)
	}
	a := strings.TrimSpace(call(t, "a <b>", "store"))
	b := strings.TrimSpace(call(t, "bee", "store", "--max-items", "20"))
	call(t, "", "tag", a, "x", "y")
	call(t, "", "pin", a)
	l := rows(t)
	if len(l) != 2 || l[1].Preview != "a <b>" || l[1].Pinned == 0 || !slices.Equal(l[1].Tags, []string{"x", "y"}) {
		t.Fatalf("%+v", l)
	}
	call(t, "", "tag", a)
	call(t, "", "unpin", a)
	if l := rows(t); l[1].Pinned != 0 || len(l[1].Tags) != 0 {
		t.Fatalf("%+v", l[1])
	}
	if s := call(t, "", "get", "newest"); s != "bee" {
		t.Fatal(s)
	}
	to := filepath.Join(t.TempDir(), "sub", "f")
	call(t, "", "get", "--to", to, a)
	if s, _ := os.ReadFile(to); string(s) != "a <b>" {
		t.Fatal(string(s))
	}
	call(t, "", "delete", b)
	fails(t, exitNotFound, "", "get", b)
	call(t, "", "undelete", b)
	call(t, "bee", "forget")
	call(t, "", "clear")
	fails(t, exitNotFound, "", "get", "newest")
	call(t, "z", "store")
	call(t, "", "unseal")
	if s := call(t, "", "get", "newest"); s != "z" {
		t.Fatal(s)
	}
}

func TestUsage(t *testing.T) {
	rig(t)
	for _, a := range [][]string{nil, {"what"}, {"get"}, {"get", "x"}, {"get", "-1"}, {"get", "../1"}, {"store", "x"}, {"list", "--now"}, {"tag"}, {"delete", "1", "2"}} {
		fails(t, exitUsage, "", a...)
	}
}

func TestSecretsAndExcludedAppsAreNeverStored(t *testing.T) {
	d := rig(t)
	skip := filepath.Join(d, "skip")
	for _, s := range []string{"sensitive", "nil", "clear"} {
		t.Setenv("CLIPBOARD_STATE", s)
		call(t, "pass", "store")
	}
	t.Setenv("CLIPBOARD_STATE", "data")
	if err := os.WriteFile(skip, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	call(t, "pass", "store", "--skip-if", skip)
	if l := rows(t); len(l) != 0 {
		t.Fatalf("%+v", l)
	}
	call(t, "ok", "store", "--skip-if", skip+"-no")
	if l := rows(t); len(l) != 1 {
		t.Fatalf("%+v", l)
	}
}

func TestKeyringTrouble(t *testing.T) {
	d := rig(t)
	mark := func(n string) { _ = os.WriteFile(filepath.Join(d, n), nil, 0o600) }
	call(t, "", "seal")
	call(t, "one", "store")
	mark("locked")
	_ = os.Remove(filepath.Join(d, "asked"))
	fails(t, exitLocked, "two", "store")
	fails(t, exitLocked, "", "list")
	if _, err := os.Stat(filepath.Join(d, "asked")); err == nil {
		t.Fatal("storing while locked opens the unlock question")
	}
	fails(t, exitLocked, "", "seal", "--no-ask")
	if _, err := os.Stat(filepath.Join(d, "asked")); err == nil {
		t.Fatal("--no-ask asks")
	}
	fails(t, exitLocked, "", "unlock")
	if _, err := os.Stat(filepath.Join(d, "asked")); err != nil {
		t.Fatal("unlock does not ask")
	}
	_ = os.Remove(filepath.Join(d, "locked"))
	mark("broken")
	fails(t, exitLocked, "", "list")
	_ = os.Remove(filepath.Join(d, "broken"))
	_ = os.Rename(filepath.Join(d, "key"), filepath.Join(d, "key2"))
	fails(t, exitLost, "two", "store")
	fails(t, exitLost, "", "seal")
	_ = os.Rename(filepath.Join(d, "key2"), filepath.Join(d, "key"))
	if l := rows(t); len(l) != 1 || l[0].Preview != "one" {
		t.Fatalf("%+v", l)
	}
	t.Setenv("PATH", t.TempDir())
	if _, err := (keyring.SecretTool{}).Get(); !errors.Is(err, keyring.ErrLocked) {
		t.Fatal("without secret-tool: ", err)
	}
}

func TestExportAndImport(t *testing.T) {
	rig(t)
	for _, s := range []string{"1", "two\nlines", "a\x00b"} {
		call(t, s, "store")
	}
	f := filepath.Join(t.TempDir(), "x.txt")
	if s := call(t, "", "export", f); s != "{\"count\":2}\n" {
		t.Fatal(s)
	}
	b, _ := os.ReadFile(f)
	if string(b) != "hoangducdt-clipboard 1\ndHdvCmxpbmVz\nMQ==\n" {
		t.Fatalf("%q", b)
	}
	call(t, "", "clear")
	if s := call(t, "", "import", f); s != "{\"count\":2,\"tooBig\":0,\"dropped\":0}\n" {
		t.Fatal(s)
	}
	if l := rows(t); len(l) != 2 || l[0].Preview != "two lines" || l[1].Preview != "1" {
		t.Fatalf("%+v", l)
	}
	if err := os.WriteFile(f, []byte("something else"), 0o600); err != nil {
		t.Fatal(err)
	}
	fails(t, exitFormat, "", "import", f)
}

func TestImportCliphistKeepsOrderPinsAndTags(t *testing.T) {
	d := rig(t)
	call(t, "", "seal")
	pins, tags := filepath.Join(d, "pins"), filepath.Join(d, "tags")
	_ = os.WriteFile(pins, []byte(`[{"text":"only pinned","at":200},{"text":"one","at":100}]`), 0o600)
	_ = os.WriteFile(tags, []byte(`{"`+tagKey("three words")+`":["work"],"`+tagKey("only pinned")+`":["p"]}`), 0o600)
	for _, n := range []string{"4", "0"} {
		if s := call(t, "", "import-cliphist", "--pins", pins, "--tags", tags); s != "{\"count\":"+n+",\"tooBig\":0,\"dropped\":0}\n" {
			t.Fatal(s)
		}
	}
	l := rows(t)
	if len(l) != 4 || l[0].Preview != "three words" || !slices.Equal(l[0].Tags, []string{"work"}) || l[1].Mime != "application/octet-stream" ||
		l[2].Preview != "one" || l[2].Pinned != 100 || l[3].Preview != "only pinned" || l[3].Pinned != 200 || l[3].Tags[0] != "p" {
		t.Fatalf("%+v", l)
	}
	if s := call(t, "", "get", "newest"); s != "three  words" {
		t.Fatal(s)
	}
}

func TestTagKeyMatchesTheShell(t *testing.T) {
	if k := tagKey("xin chào"); k != "98662641" {
		t.Fatal(k)
	}
}

func TestListGivesTheTextOfPins(t *testing.T) {
	rig(t)
	a := strings.TrimSpace(call(t, "dòng  một\nhai", "store"))
	call(t, "other", "store")
	call(t, "", "pin", a)
	l := strings.Split(call(t, "", "list", "--pin-text", "9"), "\n")
	if strings.Contains(l[0], `"text"`) || !strings.Contains(l[1], `"text":"dòng  một"`) {
		t.Fatal(l)
	}
	if strings.Contains(call(t, "", "list"), `"text":`) {
		t.Fatal("the text given unasked")
	}
}

func TestImportNeverHoldsALineLongerThanOneItemMayBe(t *testing.T) {
	long := strings.Repeat("QUFB", 3000) + "\n"
	r := bufio.NewReaderSize(strings.NewReader(long+"MQ==\n"), 16)
	line, over, err := readLine(r, 100)
	if !over || line != nil || err != nil {
		t.Fatalf("a long line: %d bytes kept, over %v, %v", len(line), over, err)
	}
	line, over, err = readLine(r, 100)
	if over || string(line) != "MQ==\n" || err != nil {
		t.Fatalf("the next line: %q %v %v", line, over, err)
	}
	rig(t)
	f := filepath.Join(t.TempDir(), "x.txt")
	if err := os.WriteFile(f, []byte("hoangducdt-clipboard 1\n"+long+"MQ==\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if s := call(t, "", "import", "--max-item-bytes", "100", f); s != "{\"count\":1,\"tooBig\":1,\"dropped\":0}\n" {
		t.Fatal(s)
	}
}
