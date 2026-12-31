package disks

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/godbus/dbus/v5"
)

func makeRealUDisksFixture() map[dbus.ObjectPath]map[string]map[string]dbus.Variant {
	return map[dbus.ObjectPath]map[string]map[string]dbus.Variant{
		"/org/freedesktop/UDisks2/drives/Samsung_990_PRO": {
			"org.freedesktop.UDisks2.Drive": {
				"Id":            dbus.MakeVariant("Samsung_990_PRO-S123"),
				"Model":         dbus.MakeVariant("Samsung SSD 990 PRO 1TB"),
				"Size":          dbus.MakeVariant(uint64(1000204886016)),
				"ConnectionBus": dbus.MakeVariant("nvme"),
				"Removable":     dbus.MakeVariant(false),
				"CanPowerOff":   dbus.MakeVariant(false),
			},
			"org.freedesktop.UDisks2.NVMe.Controller": {
				"SmartTemperature":     dbus.MakeVariant(uint16(313)),
				"SmartPowerOnHours":    dbus.MakeVariant(uint64(1200)),
				"SmartCriticalWarning": dbus.MakeVariant([]string{}),
				"SmartSelftestStatus":  dbus.MakeVariant("success"),
			},
		},
		"/org/freedesktop/UDisks2/block_devices/nvme0n1": {
			"org.freedesktop.UDisks2.Block": {
				"Device": dbus.MakeVariant([]byte("/dev/nvme0n1\x00")),
				"Id":     dbus.MakeVariant("by-id-nvme0n1"),
				"Size":   dbus.MakeVariant(uint64(1000204886016)),
				"Drive":  dbus.MakeVariant(dbus.ObjectPath("/org/freedesktop/UDisks2/drives/Samsung_990_PRO")),
			},
			"org.freedesktop.UDisks2.PartitionTable": {
				"Type": dbus.MakeVariant("gpt"),
			},
		},
		"/org/freedesktop/UDisks2/block_devices/nvme0n1p1": {
			"org.freedesktop.UDisks2.Block": {
				"Device": dbus.MakeVariant([]byte("/dev/nvme0n1p1\x00")),
				"Id":     dbus.MakeVariant("by-id-nvme0n1p1"),
				"Size":   dbus.MakeVariant(uint64(500 << 30)),
				"Drive":  dbus.MakeVariant(dbus.ObjectPath("/org/freedesktop/UDisks2/drives/Samsung_990_PRO")),
				"IdType": dbus.MakeVariant("crypto_LUKS"),
				"IdUUID": dbus.MakeVariant("luks-uuid-1"),
			},
			"org.freedesktop.UDisks2.Partition": {
				"Number": dbus.MakeVariant(uint32(1)),
				"Offset": dbus.MakeVariant(uint64(1 << 20)),
				"Size":   dbus.MakeVariant(uint64(500 << 30)),
				"Table":  dbus.MakeVariant(dbus.ObjectPath("/org/freedesktop/UDisks2/block_devices/nvme0n1")),
			},
			"org.freedesktop.UDisks2.Encrypted": {
				"CleartextDevice": dbus.MakeVariant(dbus.ObjectPath("/org/freedesktop/UDisks2/block_devices/dm_2d0")),
			},
		},
		"/org/freedesktop/UDisks2/block_devices/dm_2d0": {
			"org.freedesktop.UDisks2.Block": {
				"Device":              dbus.MakeVariant([]byte("/dev/dm-0\x00")),
				"Size":                dbus.MakeVariant(uint64(500 << 30)),
				"IdType":              dbus.MakeVariant("btrfs"),
				"IdUUID":              dbus.MakeVariant("btrfs-root-uuid"),
				"CryptoBackingDevice": dbus.MakeVariant(dbus.ObjectPath("/org/freedesktop/UDisks2/block_devices/nvme0n1p1")),
			},
			"org.freedesktop.UDisks2.Filesystem": {
				"MountPoints": dbus.MakeVariant([][]byte{[]byte("/\x00")}),
			},
		},
		"/org/freedesktop/UDisks2/block_devices/sdb": {
			"org.freedesktop.UDisks2.Block": {
				"Device": dbus.MakeVariant([]byte("/dev/sdb\x00")),
				"Id":     dbus.MakeVariant("by-id-btrfs-raid-2"),
				"Size":   dbus.MakeVariant(uint64(500 << 30)),
				"IdType": dbus.MakeVariant("btrfs"),
				"IdUUID": dbus.MakeVariant("btrfs-root-uuid"),
			},
		},
		"/org/freedesktop/UDisks2/block_devices/loop3": {
			"org.freedesktop.UDisks2.Block": {
				"Device": dbus.MakeVariant([]byte("/dev/loop3\x00")),
				"Id":     dbus.MakeVariant("loop-3-id"),
				"Size":   dbus.MakeVariant(uint64(128 << 20)),
				"IdUUID": dbus.MakeVariant("loop-uuid-3"),
			},
			"org.freedesktop.UDisks2.PartitionTable": {
				"Type": dbus.MakeVariant("gpt"),
			},
			"org.freedesktop.UDisks2.Loop": {
				"BackingFile": dbus.MakeVariant([]byte("/tmp/test.img\x00")),
			},
		},
		"/org/freedesktop/UDisks2/block_devices/loop3p1": {
			"org.freedesktop.UDisks2.Block": {
				"Device": dbus.MakeVariant([]byte("/dev/loop3p1\x00")),
				"Id":     dbus.MakeVariant("loop-3-p1"),
				"Size":   dbus.MakeVariant(uint64(64 << 20)),
				"IdType": dbus.MakeVariant("ext4"),
				"IdUUID": dbus.MakeVariant("part-uuid-1"),
			},
			"org.freedesktop.UDisks2.Partition": {
				"Number": dbus.MakeVariant(uint32(1)),
				"Offset": dbus.MakeVariant(uint64(1 << 20)),
				"Size":   dbus.MakeVariant(uint64(64 << 20)),
				"Table":  dbus.MakeVariant(dbus.ObjectPath("/org/freedesktop/UDisks2/block_devices/loop3")),
			},
			"org.freedesktop.UDisks2.Filesystem": {
				"MountPoints": dbus.MakeVariant([][]byte{}),
			},
		},
	}
}

func TestSafetyProtectionLuksBtrfsAndOnlyEnv(t *testing.T) {
	snap := ParseManagedObjects(makeRealUDisksFixture())
	MarkProtected(snap, "/dev/dm-0 / btrfs rw 0 0\n", "Filename\tType\tSize\n", nil)

	if !snap.Blocks["/org/freedesktop/UDisks2/block_devices/nvme0n1"].Protected {
		t.Fatal("root drive beneath LUKS must be protected")
	}
	if !snap.Blocks["/org/freedesktop/UDisks2/block_devices/sdb"].Protected {
		t.Fatal("second member of multi-device root btrfs must be protected")
	}
	if snap.Blocks["/org/freedesktop/UDisks2/block_devices/loop3"].Protected {
		t.Fatal("unrelated loop device should not be protected")
	}

	if _, err := VerifyWritable(snap, "/org/freedesktop/UDisks2/block_devices/nvme0n1", ""); err != ErrProtected {
		t.Fatalf("expected ErrProtected for nvme0n1, got %v", err)
	}
	if _, err := VerifyWritable(snap, "/org/freedesktop/UDisks2/block_devices/loop3", "/dev/loop9"); err != ErrNotAllowed {
		t.Fatalf("expected ErrNotAllowed when SELL_DISKS_ONLY=/dev/loop9, got %v", err)
	}
	if _, err := VerifyWritable(snap, "/org/freedesktop/UDisks2/block_devices/loop3p1", "/dev/loop3"); err != nil {
		t.Fatalf("expected loop3p1 to be allowed under SELL_DISKS_ONLY=/dev/loop3, got %v", err)
	}
	if err := CheckOnlyEnv("/dev/loop3", "/dev/loop30"); err != ErrNotAllowed {
		t.Fatalf("loop30 must not match /dev/loop3 prefix! got %v", err)
	}
}

func TestGuardAndSegmentsAndMissingPackage(t *testing.T) {
	snap := ParseManagedObjects(makeRealUDisksFixture())
	lp := snap.Blocks["/org/freedesktop/UDisks2/block_devices/loop3"]
	good := Guard{Device: "/dev/loop3", Id: "loop-3-id", Size: 128 << 20, UUID: "loop-uuid-3"}
	if err := VerifyGuard(lp, good); err != nil {
		t.Fatalf("expected valid guard, got %v", err)
	}
	bad := good
	bad.UUID = "other-uuid"
	if err := VerifyGuard(lp, bad); err != ErrMismatch {
		t.Fatalf("expected ErrMismatch on changed UUID, got %v", err)
	}

	var loopView *DiskView
	for i := range snap.Views {
		if snap.Views[i].Block.Device == "/dev/loop3" {
			loopView = &snap.Views[i]
		}
	}
	if loopView == nil || len(loopView.Segments) != 2 {
		t.Fatalf("expected 2 segments (part + free) for loop3, got %+v", loopView)
	}
	if loopView.Segments[0].Kind != "part" || loopView.Segments[1].Kind != "free" {
		t.Fatalf("unexpected segment kinds: %+v", loopView.Segments)
	}
	if MissingPackage("mkfs.exfat") != "exfatprogs" || MissingPackage("mkfs.ntfs") != "ntfsprogs" || MissingPackage("mkfs.btrfs") != "btrfs-progs" {
		t.Fatal("unexpected package mapping")
	}
	if snap.Drives["/org/freedesktop/UDisks2/drives/Samsung_990_PRO"].Smart.TempC != 40 {
		t.Fatalf("expected 40C from 313K, got %d", snap.Drives["/org/freedesktop/UDisks2/drives/Samsung_990_PRO"].Smart.TempC)
	}
}

func TestANewPartitionGetsTheTypeOfItsFileSystem(t *testing.T) {
	for fs := range allowedFS {
		for _, luks := range []bool{false, true} {
			opts := buildFormatOpts(fs, "", luks, "x", "", true)
			if v, ok := opts["update-partition-type"]; !ok || v.Value() != true {
				t.Errorf("%s, luks %v: the partition keeps the Linux type, Windows does not show it", fs, luks)
			}
		}
	}
	if v := buildFormatOpts("ext4", "", false, "", "", false)["update-partition-type"]; v.Value() != false {
		t.Error("a whole drive has no partition type to update")
	}
}

func TestADriveWhoseHealthWasNeverReadIsNotCalledHealthy(t *testing.T) {
	const ata, nvme = dbus.ObjectPath("/org/freedesktop/UDisks2/drives/Ata"), dbus.ObjectPath("/org/freedesktop/UDisks2/drives/Nvme")
	read := func(updated uint64, enabled bool) *Snapshot {
		return ParseManagedObjects(map[dbus.ObjectPath]map[string]map[string]dbus.Variant{
			ata: {"org.freedesktop.UDisks2.Drive": {}, "org.freedesktop.UDisks2.Drive.Ata": {
				"SmartSupported": dbus.MakeVariant(true), "SmartEnabled": dbus.MakeVariant(enabled), "SmartUpdated": dbus.MakeVariant(updated)}},
			nvme: {"org.freedesktop.UDisks2.Drive": {}, "org.freedesktop.UDisks2.NVMe.Controller": {"SmartUpdated": dbus.MakeVariant(updated)}},
		})
	}
	for name, c := range map[string]struct {
		updated uint64
		enabled bool
		unread  map[dbus.ObjectPath]bool
	}{
		"never read": {0, true, map[dbus.ObjectPath]bool{ata: true, nvme: true}},
		"turned off": {1798714750, false, map[dbus.ObjectPath]bool{ata: true, nvme: false}},
		"read":       {1798714750, true, map[dbus.ObjectPath]bool{ata: false, nvme: false}},
	} {
		snap := read(c.updated, c.enabled)
		for p, want := range c.unread {
			if off := snap.Drives[string(p)].Smart.Off; off != (p == ata && !c.enabled) {
				t.Errorf("%s, %s: off = %v", name, p, off)
			}
			if got := snap.Drives[string(p)].Smart.Unread; got != want {
				t.Errorf("%s, %s: unread = %v, want %v", name, p, got, want)
			}
		}
	}
}

func TestRunBenchmarkFDOnTempImage(t *testing.T) {
	dir := t.TempDir()
	img := filepath.Join(dir, "disk.img")
	f, err := os.Create(img)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if err := f.Truncate(4 << 20); err != nil {
		t.Fatal(err)
	}
	res, err := RunBenchmarkFD(context.Background(), f, 4<<20, true, 4, 256<<10, nil)
	if err != nil {
		t.Fatalf("benchmark failed: %v", err)
	}
	if len(res.Samples) != 4 || res.AvgReadMBs <= 0 || res.AvgWriteMB <= 0 {
		t.Fatalf("unexpected benchmark result: %+v", res)
	}
}

func TestBenchmarkSamplesNeverOverlap(t *testing.T) {
	f, err := os.CreateTemp(t.TempDir(), "disk")
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	const size, sample = 8 << 20, 3 << 20
	if err := f.Truncate(size); err != nil {
		t.Fatal(err)
	}
	res, err := RunBenchmarkFD(context.Background(), f, size, false, 100, sample, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Samples) != 2 {
		t.Fatal(len(res.Samples))
	}
	for i, s := range res.Samples[1:] {
		if s.Offset < res.Samples[i].Offset+sample {
			t.Errorf("%d overlaps", s.Offset)
		}
	}
}
