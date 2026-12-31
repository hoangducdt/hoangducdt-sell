package disks

import (
	"context"
	"os"
	"path/filepath"
	"testing"
)

func TestADiskIsNamedInFstabTheWayThatWasChosen(t *testing.T) {
	b := &Block{Device: "/dev/sdb1", IdUUID: "u-1", IdLabel: "Phim", PartUUID: "p-1", PartName: "Basic data partition"}
	b.Names = namesOf(b, []string{"/dev/disk/by-diskseq/9", "/dev/disk/by-path/pci-0:1.0-part1", "/dev/disk/by-id/wwn-1", "/dev/disk/by-id/usb-X_1-part1"})
	want := map[string]string{"": "UUID=u-1", "uuid": "UUID=u-1", "label": "LABEL=Phim", "partuuid": "PARTUUID=p-1", "partlabel": "", "id": "/dev/disk/by-id/usb-X_1-part1",
		"path": "/dev/disk/by-path/pci-0:1.0-part1", "device": "/dev/sdb1", "nothing": ""}
	for by, source := range want {
		if got := sourceOf(b, by); got != source {
			t.Errorf("%q: %q", by, got)
		}
	}
	b.Fstab = &Fstab{Source: "PARTLABEL=x"}
	if got := sourceOf(b, ""); got != "PARTLABEL=x" {
		t.Error("the line in fstab changed its name: " + got)
	}
}

func TestSpeedIsMeasuredWithTheAskedSamples(t *testing.T) {
	path := filepath.Join(t.TempDir(), "disk.img")
	if err := os.WriteFile(path, make([]byte, 8<<20), 0o600); err != nil {
		t.Fatal(err)
	}
	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	for asked, want := range map[int]int{0: 40, 7: 7, 100: 100, 5000: 1000} {
		res, err := RunBenchmarkFD(context.Background(), f, 8<<20, false, asked, 4<<10, func(uint64, uint64) {})
		if err != nil || len(res.Samples) != want {
			t.Fatal(asked, err)
		}
	}
}

func TestAnUnclearIdIsUsedWhenThereIsNoOther(t *testing.T) {
	const only = "/dev/disk/by-id/wwn-1"
	if got := clearest([]string{"/dev/disk/by-path/x", only}, "/dev/disk/by-id/"); got != only {
		t.Error(got)
	}
	if got := clearest(nil, "/dev/disk/by-id/"); got != "" {
		t.Error(got)
	}
}

func TestALabelTwoPartitionsShareIsNotOffered(t *testing.T) {
	a := &Block{Device: "/dev/sdb1", IdUUID: "u-1", IdLabel: "Data", PartName: "Linux"}
	b := &Block{Device: "/dev/sdc1", IdUUID: "u-2", IdLabel: "Data", PartName: "Linux"}
	c := &Block{Device: "/dev/sdd1", IdUUID: "u-3", IdLabel: "Phim", PartName: "Rieng"}
	for _, x := range []*Block{a, b, c} {
		x.Names = namesOf(x, nil)
	}
	dropShared(map[string]*Block{"/a": a, "/b": b, "/c": c})
	for _, x := range []*Block{a, b} {
		if sourceOf(x, "label") != "" || sourceOf(x, "partlabel") != "" || sourceOf(x, "uuid") == "" {
			t.Error(x.Device, x.Names)
		}
	}
	if sourceOf(c, "label") != "LABEL=Phim" || sourceOf(c, "partlabel") != "PARTLABEL=Rieng" {
		t.Error(c.Names)
	}
}
