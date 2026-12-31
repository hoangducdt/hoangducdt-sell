package disks

import (
	"errors"
	"github.com/godbus/dbus/v5"
	"golang.org/x/sys/unix"
	"os"
	"path/filepath"
	"testing"
)

func twoDisks(kind, label string) *Snapshot {
	s := &Snapshot{Blocks: map[string]*Block{}, Drives: map[string]*Drive{"A": {}, "B": {}, "C": {}}}
	for _, b := range []*Block{
		{Path: "sda", Device: "/dev/sda", Drive: "A"}, {Path: "sda1", Device: "/dev/sda1", Drive: "A", PartTable: "sda", IsPartition: true, IdType: kind, IdLabel: label},
		{Path: "sdb", Device: "/dev/sdb", Drive: "B"}, {Path: "sdb1", Device: "/dev/sdb1", Drive: "B", PartTable: "sdb", IsPartition: true, IdType: kind, IdLabel: label},
		{Path: "sdc", Device: "/dev/sdc", Drive: "C"}, {Path: "sdc1", Device: "/dev/sdc1", Drive: "C", PartTable: "sdc", IsPartition: true, IdType: "vfat"},
		{Path: "loop3", Device: "/dev/loop3", IsLoop: true},
	} {
		s.Blocks[b.Path] = b
	}
	return s
}

func TestEveryDiskOfAZfsRootPoolIsTheSystem(t *testing.T) {
	s := twoDisks("zfs_member", "rpool")
	s.Blocks["sdc1"].IdType, s.Blocks["sdc1"].IdLabel = "zfs_member", "tank"
	MarkProtected(s, "rpool/ROOT/cachyos / zfs rw 0 0\nrpool/home /home zfs rw 0 0\ntank/data /mnt/data zfs rw 0 0\n", "Filename\n", nil)
	for _, p := range []string{"sda1", "sda", "sdb1", "sdb"} {
		if _, err := VerifyWritable(s, p, ""); !errors.Is(err, ErrProtected) {
			t.Fatalf("%s of the root pool: %v", p, err)
		}
	}
	if _, err := VerifyWritable(s, "sdc1", ""); err != nil {
		t.Fatalf("a pool that is not the system's stays usable: %v", err)
	}
}

func TestEveryDeviceOfAMultiDeviceBcachefsRootIsTheSystem(t *testing.T) {
	s := twoDisks("bcachefs", "")
	MarkProtected(s, "/dev/sda1:/dev/sdb1 / bcachefs rw 0 0\n", "Filename\n", nil)
	for _, p := range []string{"sda1", "sdb1", "sdb"} {
		if !s.Blocks[p].Protected {
			t.Fatalf("%s of the root file system is not protected", p)
		}
	}
}

func TestADiskThatHoldsAServicesDataIsProtected(t *testing.T) {
	root := "/dev/sda1 / ext4 rw 0 0\n/dev/sdb1 /mnt/F btrfs rw 0 0\n"
	for _, dir := range []string{"/var/lib/docker", "/var/lib/containerd", "/usr/local", "/opt/x", "/root/a", "/nix/store", "/boot/loader", "/efi"} {
		s := twoDisks("btrfs", "")
		MarkProtected(s, root+"/dev/sdb1 "+dir+" btrfs rw 0 0\n", "Filename\n", nil)
		if _, err := VerifyWritable(s, "sdb1", ""); !errors.Is(err, ErrProtected) {
			t.Errorf("%s: the disk can be erased while a service uses it: %v", dir, err)
		}
		if got := s.Blocks["sdb"].ProtectReason; got != dir {
			t.Errorf("%s: reason = %q", dir, got)
		}
	}
	for _, dir := range []string{"/various", "/optical", "/home/an/data", "/run/media/an/USB", "/mnt/var/lib"} {
		s := twoDisks("btrfs", "")
		MarkProtected(s, root+"/dev/sdb1 "+dir+" btrfs rw 0 0\n", "Filename\n", nil)
		if _, err := VerifyWritable(s, "sdb1", ""); err != nil {
			t.Errorf("%s: a data disk stays usable: %v", dir, err)
		}
	}
}

func TestEveryLineOfFstabCounts(t *testing.T) {
	line := func(dir string) []any {
		return []any{"fstab", map[string]dbus.Variant{"fsname": raw("UUID=x"), "dir": raw(dir), "opts": raw("defaults")}}
	}
	v := dbus.MakeVariant([][]any{line("/mnt/F"), line("/var/lib/docker")})
	s := twoDisks("ext4", "")
	s.Blocks["sdc1"].Fstab, s.Blocks["sdc1"].fstabDirs = fstabOf(v), fstabDirs(v)
	MarkProtected(s, "/dev/sda1 / ext4 rw 0 0\n", "Filename\n", nil)
	if s.Blocks["sdc1"].Fstab.Dir != "/mnt/F" || s.Blocks["sdc1"].ProtectReason != "/var/lib/docker" {
		t.Fatalf("the second line was missed: %+v", s.Blocks["sdc1"])
	}
}

func TestASystemPlaceInFstabIsProtectedWhileItIsNotMounted(t *testing.T) {
	s := twoDisks("ext4", "")
	s.Blocks["sdc1"].fstabDirs = []string{"/efi"}
	s.Blocks["sdb1"].fstabDirs = []string{"/mnt/films"}
	MarkProtected(s, "/dev/sda1 / ext4 rw 0 0\nsystemd-1 /efi autofs rw 0 0\n", "Filename\n", nil)
	if _, err := VerifyWritable(s, "sdc", ""); !errors.Is(err, ErrProtected) {
		t.Fatalf("the boot partition waiting to be mounted: %v", err)
	}
	if _, err := VerifyWritable(s, "sdb1", ""); err != nil {
		t.Fatalf("a data disk in fstab stays usable: %v", err)
	}
}

func TestWhenTheSystemDiskIsUnknownOnlyLoopDevicesAreWritable(t *testing.T) {
	s := twoDisks("ext4", "")
	MarkProtected(s, "overlay / overlay rw 0 0\n", "Filename\n", nil)
	if !s.RootUnknown {
		t.Fatal("the snapshot should say the system disk is unknown")
	}
	if _, err := VerifyWritable(s, "sdc1", ""); !errors.Is(err, ErrNoRoot) {
		t.Fatalf("got %v", err)
	}
	if _, err := VerifyWritable(s, "loop3", ""); err != nil {
		t.Fatalf("a loop device stays usable: %v", err)
	}
	other := twoDisks("ext4", "")
	other.Blocks["sdb1"].fstabDirs = []string{"/"}
	MarkProtected(other, "overlay / overlay rw 0 0\n", "Filename\n", nil)
	if !other.RootUnknown {
		t.Fatal("a line in fstab does not show where the running system is")
	}
	known := twoDisks("ext4", "")
	MarkProtected(known, "/dev/sda1 / ext4 rw 0 0\n", "Filename\n", nil)
	if known.RootUnknown {
		t.Fatal("the root is on sda1")
	}
	viaUdisks := twoDisks("ext4", "")
	viaUdisks.Blocks["sdb1"].MountPoints = []string{"/"}
	MarkProtected(viaUdisks, "/dev/root / ext4 rw 0 0\n", "Filename\n", nil)
	if viaUdisks.RootUnknown || !viaUdisks.Blocks["sdb"].Protected {
		t.Fatal("UDisks says sdb1 holds the root")
	}
}

func TestABlockHeldByAnotherDeviceIsInUse(t *testing.T) {
	root := t.TempDir()
	old := sysBlock
	sysBlock = root
	defer func() { sysBlock = old }()
	for _, d := range []string{"sdb1/holders/dm-3", "sdb2/holders", "sdb/holders"} {
		if err := os.MkdirAll(filepath.Join(root, d), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	free := []*Block{{Device: "/dev/sdb2"}, {Device: "/dev/sdb"}}
	if err := stillUsed(free); err != nil {
		t.Fatal(err)
	}
	if err := stillUsed(append(free, &Block{Device: "/dev/sdb1"})); !errors.Is(err, ErrInUse) {
		t.Fatalf("an LVM, RAID or device-mapper member: %v", err)
	}
	for _, b := range []*Block{{MountPoints: []string{"/mnt/x"}}, {SwapActive: true}, {CleartextDevice: "c"}} {
		if !errors.Is(stillUsed([]*Block{b}), ErrInUse) {
			t.Fatal(b)
		}
	}
}

func TestAnImageIsNotSavedOverAnotherFileUnlessAsked(t *testing.T) {
	dir := t.TempDir()
	out := filepath.Join(dir, "đĩa.img")
	mine := []byte("của người dùng")
	os.WriteFile(out, mine, 0o644)
	tmp := filepath.Join(dir, ".sell-image-1")
	os.WriteFile(tmp, []byte("ảnh mới"), 0o600)
	if err := settle(tmp, out, false); !errors.Is(err, ErrExists) {
		t.Fatalf("got %v", err)
	}
	if got, _ := os.ReadFile(out); string(got) != string(mine) {
		t.Fatal("the user's file was replaced")
	}
	if err := settle(tmp, out, true); err != nil {
		t.Fatal(err)
	}
	if got, _ := os.ReadFile(out); string(got) != "ảnh mới" {
		t.Fatal(string(got))
	}
	fresh := filepath.Join(dir, "mới.img")
	os.WriteFile(tmp, []byte("x"), 0o600)
	if err := settle(tmp, fresh, false); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(tmp); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("the temporary file was left behind")
	}
	if errCode(ErrExists) != "exists" || errCode(ErrNoRoot) != "noroot" {
		t.Fatal("codes")
	}
}

func TestAnImageIsPutInPlaceOnFileSystemsWithoutLinksOrTheNewRename(t *testing.T) {
	old := renameNew
	defer func() { renameNew = old }()
	for _, refuse := range []error{nil, unix.EINVAL} {
		renameNew = old
		if refuse != nil {
			renameNew = func(string, string) error { return refuse }
		}
		dir := t.TempDir()
		tmp, out := filepath.Join(dir, "tmp"), filepath.Join(dir, "a.img")
		os.WriteFile(tmp, []byte("new"), 0o600)
		if err := settle(tmp, out, false); err != nil {
			t.Fatal(refuse, err)
		}
		os.WriteFile(tmp, []byte("newer"), 0o600)
		if err := settle(tmp, out, false); !errors.Is(err, ErrExists) {
			t.Fatal(refuse, err)
		}
		if raw, _ := os.ReadFile(out); string(raw) != "new" {
			t.Fatalf("%v: %q", refuse, raw)
		}
	}
}

func TestAPartitionHiddenByUDisksIsListedAndNotDrawnAsFreeSpace(t *testing.T) {
	const at = "/org/freedesktop/UDisks2/block_devices/"
	objs := map[dbus.ObjectPath]map[string]map[string]dbus.Variant{
		at + "sdb": {
			"org.freedesktop.UDisks2.Block":          {"Device": dbus.MakeVariant([]byte("/dev/sdb\x00")), "Size": dbus.MakeVariant(uint64(8 << 30))},
			"org.freedesktop.UDisks2.PartitionTable": {"Type": dbus.MakeVariant("gpt")},
		},
		at + "sdb1": {
			"org.freedesktop.UDisks2.Block":      {"Device": dbus.MakeVariant([]byte("/dev/sdb1\x00")), "Size": dbus.MakeVariant(uint64(4 << 30)), "HintIgnore": dbus.MakeVariant(true)},
			"org.freedesktop.UDisks2.Partition":  {"Offset": dbus.MakeVariant(uint64(1 << 20)), "Size": dbus.MakeVariant(uint64(4 << 30)), "Table": dbus.MakeVariant(dbus.ObjectPath(at + "sdb"))},
			"org.freedesktop.UDisks2.Filesystem": {"MountPoints": dbus.MakeVariant([][]byte{[]byte("/mnt/efi\x00")})},
		},
		at + "zram0": {
			"org.freedesktop.UDisks2.Block": {"Device": dbus.MakeVariant([]byte("/dev/zram0\x00")), "Size": dbus.MakeVariant(uint64(8 << 30)), "HintIgnore": dbus.MakeVariant(true)},
		},
	}
	snap := ParseManagedObjects(objs)
	if snap.Blocks[at+"zram0"] != nil {
		t.Error("a hidden device that is no partition is listed")
	}
	disk := snap.Blocks[at+"sdb"]
	held := inside(snap, disk)
	if len(held) != 1 || !errors.Is(stillUsed(held), ErrInUse) {
		t.Fatalf("the hidden partition is not seen in use: %v", held)
	}
	for _, s := range BuildSegments(disk.Size, held) {
		if s.Kind == "free" && s.Offset < 4<<30 {
			t.Errorf("free space over the hidden partition: %+v", s)
		}
	}
}
