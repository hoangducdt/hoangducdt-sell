package main

import (
	"archive/zip"
	"bytes"
	"encoding/binary"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func TestTheExtensionIsPackedWithAKeyOfThisMachine(t *testing.T) {
	state := filepath.Join(t.TempDir(), "get")
	id, version, err := pack("../browser", state)
	if err != nil {
		t.Fatal(err)
	}
	again, _, err := pack("../browser", state)
	if err != nil || again != id || len(id) != 32 {
		t.Fatal("the identity changed", id, again, err)
	}
	if other, _, _ := pack("../browser", filepath.Join(t.TempDir(), "get")); other == id {
		t.Fatal("two machines share a key")
	}
	if st, err := os.Stat(filepath.Join(state, "extension-key.pem")); err != nil || st.Mode().Perm() != 0o600 {
		t.Fatal("the key can be read by others", err)
	}
	raw, err := os.ReadFile(filepath.Join(state, "extension.crx"))
	if err != nil || string(raw[:4]) != "Cr24" || binary.LittleEndian.Uint32(raw[4:]) != 3 {
		t.Fatal("not a CRX3 file", err)
	}
	body := raw[12+binary.LittleEndian.Uint32(raw[8:]):]
	z, err := zip.NewReader(bytes.NewReader(body), int64(len(body)))
	if err != nil {
		t.Fatal(err)
	}
	f, err := z.Open("manifest.json")
	if err != nil {
		t.Fatal(err)
	}
	inside, _ := io.ReadAll(f)
	var m struct{ Version, Key string }
	if json.Unmarshal(inside, &m) != nil || m.Version != version || m.Key == "" {
		t.Fatal(string(inside))
	}
}

func TestADamagedKeyIsNotReplacedInSilence(t *testing.T) {
	state := t.TempDir()
	os.WriteFile(filepath.Join(state, "extension-key.pem"), []byte("x"), 0o600)
	if _, _, err := pack("../browser", state); err == nil {
		t.Fatal("packed with a new identity")
	}
}

func TestFirefoxGetsAFormThatMayReadSitesWithoutAsking(t *testing.T) {
	state := t.TempDir()
	if _, _, err := pack("../browser", state); err != nil {
		t.Fatal(err)
	}
	z, err := zip.OpenReader(filepath.Join(state, "extension.xpi"))
	if err != nil {
		t.Fatal(err)
	}
	defer z.Close()
	f, err := z.Open("manifest.json")
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	var m struct {
		Version     int            `json:"manifest_version"`
		Permissions []string       `json:"permissions"`
		Button      map[string]any `json:"browser_action"`
		Background  map[string]any `json:"background"`
		Hosts       []string       `json:"host_permissions"`
	}
	if err := json.NewDecoder(f).Decode(&m); err != nil {
		t.Fatal(err)
	}
	if m.Version != 2 || !slices.Contains(m.Permissions, "https://*/*") || !slices.Contains(m.Permissions, "http://*/*") || m.Button == nil || m.Background["service_worker"] != nil || m.Hosts != nil {
		t.Fatalf("%+v", m)
	}
}
