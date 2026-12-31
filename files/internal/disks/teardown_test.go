package disks

import (
	"testing"

	"github.com/godbus/dbus/v5"
)

func TestOnlyADriveWithBootEntriesAsksToChangeTheSystemFiles(t *testing.T) {
	disk := func(change func(s *Snapshot)) *Snapshot {
		s := twoDisks("ext4", "")
		change(s)
		return s
	}
	for name, c := range map[string]struct {
		snap *Snapshot
		want bool
	}{
		"a plain stick":                         {disk(func(s *Snapshot) {}), false},
		"a partition in fstab":                  {disk(func(s *Snapshot) { s.Blocks["sdc1"].HasFstab = true }), true},
		"a partition in crypttab":               {disk(func(s *Snapshot) { s.Blocks["sdc1"].HasCrypttab = true }), true},
		"the drive itself in fstab":             {disk(func(s *Snapshot) { s.Blocks["sdc"].HasFstab = true }), true},
		"a locked partition with entries below": {disk(func(s *Snapshot) { s.Blocks["sdc1"].childConf = true }), true},
		"another drive in fstab":                {disk(func(s *Snapshot) { s.Blocks["sda1"].HasFstab = true }), false},
	} {
		_, got := teardown(c.snap, c.snap.Blocks["sdc"], emptyOpts())["tear-down"]
		if got != c.want {
			t.Errorf("%s: tear-down sent %v, want %v", name, got, c.want)
		}
	}
}

func TestEntriesBelowALockedPartitionAreRead(t *testing.T) {
	const p = dbus.ObjectPath("/org/freedesktop/UDisks2/block_devices/sdc1")
	read := func(items [][]any) bool {
		return ParseManagedObjects(map[dbus.ObjectPath]map[string]map[string]dbus.Variant{p: {
			"org.freedesktop.UDisks2.Block":     {"Device": dbus.MakeVariant([]byte("/dev/sdc1\x00"))},
			"org.freedesktop.UDisks2.Encrypted": {"ChildConfiguration": dbus.MakeVariant(items)},
		}}).Blocks[string(p)].childConf
	}
	if read([][]any{}) || !read([][]any{{"fstab", map[string]dbus.Variant{}}}) {
		t.Fatal("ChildConfiguration is not read")
	}
}
