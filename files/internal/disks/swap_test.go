package disks

import (
	"bufio"
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/godbus/dbus/v5"
)

type fakeUD struct {
	mu   sync.Mutex
	id   string
	size uint64
	uuid string
	disk string
}

func (f *fakeUD) GetManagedObjects() (map[dbus.ObjectPath]map[string]map[string]dbus.Variant, *dbus.Error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	blk := func(dev, id string, size uint64, uuid string) map[string]dbus.Variant {
		return map[string]dbus.Variant{
			"Device": dbus.MakeVariant([]byte(dev + "\x00")), "Id": dbus.MakeVariant(id), "Size": dbus.MakeVariant(size),
			"IdUUID": dbus.MakeVariant(uuid), "Drive": dbus.MakeVariant(dbus.ObjectPath("/")),
		}
	}
	return map[dbus.ObjectPath]map[string]map[string]dbus.Variant{
		"/org/freedesktop/UDisks2/block_devices/root": {
			"org.freedesktop.UDisks2.Block":      blk("/dev/zzroot", "root", 1<<30, "r"),
			"org.freedesktop.UDisks2.Filesystem": {"MountPoints": dbus.MakeVariant([][]byte{[]byte("/\x00")})},
		},
		"/org/freedesktop/UDisks2/block_devices/sdzz": {"org.freedesktop.UDisks2.Block": blk("/dev/sdzz", f.id, f.size, f.uuid)},
	}, nil
}

func (f *fakeUD) OpenForRestore(opts map[string]dbus.Variant) (dbus.UnixFD, *dbus.Error) {
	f.mu.Lock()
	f.id, f.size, f.uuid = "OTHER-STICK-9999", 4<<20, "other-uuid"
	f.mu.Unlock()
	h, err := os.OpenFile(f.disk, os.O_RDWR, 0)
	if err != nil {
		return 0, dbus.MakeFailedError(err)
	}
	return dbus.UnixFD(h.Fd()), nil
}

func (f *fakeUD) OpenForBenchmark(opts map[string]dbus.Variant) (dbus.UnixFD, *dbus.Error) {
	return f.OpenForRestore(opts)
}

func (f *fakeUD) Rescan(opts map[string]dbus.Variant) *dbus.Error { return nil }

func TestAnImageIsNotWrittenOnADiskSwappedWhileThePasswordIsAsked(t *testing.T) {
	dir := t.TempDir()
	d := exec.Command("dbus-daemon", "--session", "--nofork", "--print-address", "--address=unix:path="+filepath.Join(dir, "b"))
	out, err := d.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := d.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() { d.Process.Kill(); d.Wait() }()
	addr, _ := bufio.NewReader(out).ReadString('\n')
	srv, err := dbus.Connect(strings.TrimSpace(addr))
	if err != nil {
		t.Fatal(err)
	}
	defer srv.Close()
	disk := filepath.Join(dir, "other-stick")
	os.WriteFile(disk, []byte(strings.Repeat("PHOTOS!!", 1<<17)), 0o600)
	f := &fakeUD{id: "MY-STICK-0001", size: 2 << 20, uuid: "mine", disk: disk}
	srv.Export(f, udisksRoot, "org.freedesktop.DBus.ObjectManager")
	srv.Export(f, "/org/freedesktop/UDisks2/block_devices/sdzz", "org.freedesktop.UDisks2.Block")
	if r, err := srv.RequestName(udisksBus, 0); err != nil || r != dbus.RequestNameReplyPrimaryOwner {
		t.Fatal(r, err)
	}
	cl, err := dbus.Connect(strings.TrimSpace(addr))
	if err != nil {
		t.Fatal(err)
	}
	defer cl.Close()
	c := NewClient(cl, "")
	snap, err := c.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	p := "/org/freedesktop/UDisks2/block_devices/sdzz"
	b := snap.Blocks[p]
	if b == nil {
		t.Fatal("no block", snap.Blocks)
	}
	g := Guard{Device: b.Device, Id: b.Id, Size: b.Size, UUID: b.IdUUID}
	img := filepath.Join(dir, "x.img")
	os.WriteFile(img, []byte(strings.Repeat("IMAGE...", 1<<17)), 0o600)
	err = c.RestoreImage(context.Background(), p, img, g, func(a, b uint64) {})
	head := make([]byte, 8)
	h, _ := os.Open(disk)
	h.Read(head)
	if string(head) != "PHOTOS!!" {
		t.Error("the image was written over a disk that is not the one the person confirmed")
	}
	if !errors.Is(err, ErrMismatch) {
		t.Error("expected ErrMismatch, got", err)
	}
	f.mu.Lock()
	f.id, f.size, f.uuid = "MY-STICK-0001", 2<<20, "mine"
	f.mu.Unlock()
	if _, err = c.Benchmark(context.Background(), p, true, 1, 1<<20, g, func(a, b uint64) {}); !errors.Is(err, ErrMismatch) {
		t.Error("the speed test wrote on another disk:", err)
	}
	h.Seek(0, 0)
	h.Read(head)
	if string(head) != "PHOTOS!!" {
		t.Error("the speed test wrote over another disk")
	}
}

func TestADeviceIsComparedByItsNumber(t *testing.T) {
	null, _ := os.Stat("/dev/null")
	zero, _ := os.Stat("/dev/zero")
	h, err := os.Open("/dev/null")
	if err != nil {
		t.Fatal(err)
	}
	defer h.Close()
	open, _ := h.Stat()
	if !sameNode(open, null) || sameNode(open, zero) {
		t.Fatal("device numbers not compared")
	}
}

func TestPluggingADiskInAgainIsNoticed(t *testing.T) {
	block := t.TempDir()
	put := func(seq string) {
		if err := os.WriteFile(filepath.Join(block, "sdz", "diskseq"), []byte(seq+"\n"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.MkdirAll(filepath.Join(block, "sdz", "sdz1"), 0o700); err != nil {
		t.Fatal(err)
	}
	put("41")
	if got := plugged(filepath.Join(block, "sdz")); got != "41" {
		t.Fatal(got)
	}
	if got := plugged(filepath.Join(block, "sdz", "sdz1")); got != "41" {
		t.Fatal("a partition follows its disk", got)
	}
	put("42")
	if plugged(filepath.Join(block, "sdz", "sdz1")) == "41" {
		t.Fatal("the same number after plugging in again")
	}
}
