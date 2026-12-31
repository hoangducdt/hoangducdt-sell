package main

import (
	"archive/zip"
	"bytes"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"encoding/pem"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

func signer(path string) (*rsa.PrivateKey, error) {
	raw, err := os.ReadFile(path)
	if err == nil {
		block, _ := pem.Decode(raw)
		if block == nil {
			return nil, errors.New("the signing key is damaged: " + path)
		}
		return x509.ParsePKCS1PrivateKey(block.Bytes)
	}
	if !errors.Is(err, fs.ErrNotExist) {
		return nil, err
	}
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, err
	}
	out, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return nil, err
	}
	err = pem.Encode(out, &pem.Block{Type: "RSA PRIVATE KEY", Bytes: x509.MarshalPKCS1PrivateKey(key)})
	return key, errors.Join(err, out.Sync(), out.Close())
}

func forFirefox(m map[string]any) error {
	may, ok := m["permissions"].([]any)
	sites, ok2 := m["host_permissions"].([]any)
	back, ok3 := m["background"].(map[string]any)
	if !ok || !ok2 || !ok3 || m["action"] == nil {
		return errors.New("the manifest lacks permissions, background or action")
	}
	m["manifest_version"] = 2
	m["permissions"] = append(may, sites...)
	m["browser_action"] = m["action"]
	delete(back, "service_worker")
	for _, k := range []string{"host_permissions", "action", "key", "minimum_chrome_version"} {
		delete(m, k)
	}
	return nil
}

func zipped(dir string, public []byte) (body []byte, version string, err error) {
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	err = filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		if !d.Type().IsRegular() {
			return errors.New("not a plain file: " + path)
		}
		raw, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		name, err := filepath.Rel(dir, path)
		if err != nil {
			return err
		}
		if name == "manifest.json" {
			var m map[string]any
			if err := json.Unmarshal(raw, &m); err != nil {
				return err
			}
			version, _ = m["version"].(string)
			if public != nil {
				m["key"] = base64.StdEncoding.EncodeToString(public)
			} else if err := forFirefox(m); err != nil {
				return err
			}
			if raw, err = json.MarshalIndent(m, "", "  "); err != nil {
				return err
			}
		}
		w, err := z.CreateHeader(&zip.FileHeader{Name: filepath.ToSlash(name), Method: zip.Deflate})
		if err != nil {
			return err
		}
		_, err = w.Write(raw)
		return err
	})
	if err = errors.Join(err, z.Close()); err != nil {
		return nil, "", err
	}
	if version == "" {
		return nil, "", errors.New("the manifest has no version")
	}
	return buf.Bytes(), version, nil
}

func field(number int, value []byte) []byte {
	out := binary.AppendUvarint(nil, uint64(number<<3|2))
	return append(binary.AppendUvarint(out, uint64(len(value))), value...)
}

func extensionID(public []byte) string {
	sum := sha256.Sum256(public)
	var id strings.Builder
	for _, b := range sum[:16] {
		id.WriteByte('a' + b>>4)
		id.WriteByte('a' + b&15)
	}
	return id.String()
}

func crx(key *rsa.PrivateKey, public, body []byte) ([]byte, error) {
	id := sha256.Sum256(public)
	signed := field(1, id[:16])
	h := sha256.New()
	h.Write([]byte("CRX3 SignedData\x00"))
	h.Write(binary.LittleEndian.AppendUint32(nil, uint32(len(signed))))
	h.Write(signed)
	h.Write(body)
	signature, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, h.Sum(nil))
	if err != nil {
		return nil, err
	}
	header := append(field(2, append(field(1, public), field(2, signature)...)), field(10000, signed)...)
	out := binary.LittleEndian.AppendUint32([]byte("Cr24"), 3)
	out = binary.LittleEndian.AppendUint32(out, uint32(len(header)))
	return append(append(out, header...), body...), nil
}

func put(path string, raw []byte) error {
	f, err := os.CreateTemp(filepath.Dir(path), ".sell-*")
	if err != nil {
		return err
	}
	_, err = f.Write(raw)
	err = errors.Join(err, f.Chmod(0o644), f.Close())
	if err == nil {
		err = os.Rename(f.Name(), path)
	}
	if err != nil {
		os.Remove(f.Name())
	}
	return err
}

func pack(dir, state string) (id, version string, err error) {
	key, err := signer(filepath.Join(state, "extension-key.pem"))
	if err != nil {
		return "", "", err
	}
	public, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
	if err != nil {
		return "", "", err
	}
	body, version, err := zipped(dir, public)
	if err != nil {
		return "", "", err
	}
	signed, err := crx(key, public, body)
	if err != nil {
		return "", "", err
	}
	plain, _, err := zipped(dir, nil)
	if err != nil {
		return "", "", err
	}
	return extensionID(public), version, errors.Join(put(filepath.Join(state, "extension.crx"), signed), put(filepath.Join(state, "extension.xpi"), plain))
}
