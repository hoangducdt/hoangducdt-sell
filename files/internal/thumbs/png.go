package thumbs

import (
	"bytes"
	"encoding/binary"
	"errors"
	"hash/crc32"
	"io"
	"os"
	"path/filepath"
)

const signature = "\x89PNG\r\n\x1a\n"

var errPNG = errors.New("not a picture")

func tags(file string) (map[string]string, error) {
	f, err := os.Open(file)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	head := make([]byte, 8)
	if _, err := io.ReadFull(f, head); err != nil || string(head) != signature {
		return nil, errPNG
	}
	out := map[string]string{}
	for {
		if _, err := io.ReadFull(f, head); err != nil {
			return out, nil
		}
		n, kind := int64(binary.BigEndian.Uint32(head)), string(head[4:])
		if kind == "IEND" {
			return out, nil
		}
		if kind != "tEXt" || n > 1<<16 {
			if _, err := f.Seek(n+4, io.SeekCurrent); err != nil {
				return out, nil
			}
			continue
		}
		body := make([]byte, n+4)
		if _, err := io.ReadFull(f, body); err != nil {
			return out, nil
		}
		if k, v, ok := bytes.Cut(body[:n], []byte{0}); ok {
			out[string(k)] = string(v)
		}
	}
}

func text(key, val string) []byte {
	body := append([]byte("tEXt"+key+"\x00"), val...)
	out := binary.BigEndian.AppendUint32(nil, uint32(len(body)-4))
	out = append(out, body...)
	return binary.BigEndian.AppendUint32(out, crc32.ChecksumIEEE(body))
}

func tagged(png []byte, uri, mtime string) ([]byte, error) {
	if len(png) < 33 || string(png[:8]) != signature || string(png[12:16]) != "IHDR" {
		return nil, errPNG
	}
	out := append([]byte{}, png[:33]...)
	out = append(out, text("Thumb::URI", uri)...)
	out = append(out, text("Thumb::MTime", mtime)...)
	out = append(out, text("Software", "Hoang Duc Sell")...)
	return append(out, png[33:]...), nil
}

func write(file string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(file), 0o700); err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(file), ".sell-*")
	if err != nil {
		return err
	}
	_, err = f.Write(data)
	if e := f.Close(); err == nil {
		err = e
	}
	if err == nil {
		err = os.Rename(f.Name(), file)
	}
	if err != nil {
		_ = os.Remove(f.Name())
	}
	return err
}
