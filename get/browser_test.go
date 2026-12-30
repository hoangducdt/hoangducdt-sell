package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

func packed(x any) []byte {
	raw, _ := json.Marshal(x)
	return append(binary.LittleEndian.AppendUint32(nil, uint32(len(raw))), raw...)
}

func TestTheBrowserHandsADownloadOver(t *testing.T) {
	h := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Cookie") != "a=1" {
			w.WriteHeader(403)
			return
		}
		w.Write([]byte("picture"))
	}))
	defer h.Close()
	home := t.TempDir()
	env := append(os.Environ(), "SELL_GET_AS_ITSELF=1", "HOME="+home, "XDG_STATE_HOME="+home+"/state", "XDG_RUNTIME_DIR="+t.TempDir())
	p := exec.Command(os.Args[0], "browser", "chrome-extension://x/")
	p.Env = env
	p.Stdin = bytes.NewReader(append(packed(map[string]any{"url": h.URL + "/a.jpg", "name": "Ảnh.jpg", "visit": map[string]string{"cookie": "a=1"}}),
		packed(map[string]any{"url": "file:///etc/passwd"})...))
	out, err := p.Output()
	if err != nil {
		t.Fatal(err)
	}
	var all []reply
	for in := bytes.NewReader(out); in.Len() > 0; {
		raw, err := hear(in)
		if err != nil {
			t.Fatal(err)
		}
		var r reply
		json.Unmarshal(raw, &r)
		all = append(all, r)
	}
	if len(all) != 2 || !all[0].OK || all[1].OK || all[1].Why != "link" {
		t.Fatalf("%+v", all)
	}
	for end := time.Now().Add(5 * time.Second); ; time.Sleep(10 * time.Millisecond) {
		if raw, _ := os.ReadFile(filepath.Join(home, "Downloads", "Ảnh.jpg")); string(raw) == "picture" {
			return
		}
		if time.Now().After(end) {
			t.Fatal("never arrived")
		}
	}
}

func TestAMessageTooLongIsRefused(t *testing.T) {
	if err := browser(bytes.NewReader([]byte{0xff, 0xff, 0xff, 0xff}), io.Discard); err == nil {
		t.Fatal("taken")
	}
}
