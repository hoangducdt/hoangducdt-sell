package disks

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"testing"

	"github.com/godbus/dbus/v5"
)

func TestLogicalPartitionsLieInsideTheExtendedOne(t *testing.T) {
	const m = 1 << 20
	got := ""
	for _, s := range BuildSegments(1000*m, []*Block{
		{Path: "p5", PartOffset: 502 * m, PartSize: 100 * m, IsContained: true},
		{Path: "p2", PartOffset: 501 * m, PartSize: 400 * m, IsContainer: true},
		{Path: "p1", PartOffset: m, PartSize: 500 * m},
	}) {
		got += fmt.Sprintf("%s:%s:%d:%d:%v ", s.Kind, s.BlockPath, s.Offset/m, s.Size/m, s.Within)
	}
	if got != "part:p1:1:500:false extended:p2:501:400:false part:p5:502:100:true free::602:299:true free::901:98:false " {
		t.Fatal(got)
	}
}

func TestWhatIsInsideComesFirst(t *testing.T) {
	snap := &Snapshot{Blocks: map[string]*Block{"disk": {Path: "disk", Device: "/dev/loop3"}, "part": {Path: "part", Device: "/dev/loop3p1", PartTable: "disk", CleartextDevice: "clear"},
		"clear": {Path: "clear", Device: "/dev/dm-9", CryptoBackingDevice: "part"}}}
	box := &Snapshot{Blocks: map[string]*Block{"box": {Path: "box", PartTable: "disk", IsContainer: true}, "in": {Path: "in", PartTable: "disk", IsContained: true}, "out": {Path: "out", PartTable: "disk"}}}
	if l := inside(box, box.Blocks["box"]); len(l) != 1 || l[0].Path != "in" {
		t.Fatal("an extended partition holds its logical ones", l)
	}
	got := ""
	for _, b := range inside(snap, snap.Blocks["disk"]) {
		got += b.Path + " "
	}
	if got != "clear part " {
		t.Fatal(got)
	}
	if _, err := VerifyWritable(snap, "clear", "/dev/loop3"); err != nil {
		t.Fatal("an unlocked device follows the drive that holds it:", err)
	}
	if _, err := VerifyWritable(snap, "clear", "/dev/loop4"); !errors.Is(err, ErrNotAllowed) {
		t.Fatal(err)
	}
}

func TestMountPlaceAndOptions(t *testing.T) {
	for dir, want := range map[string]bool{"/mnt/data": true, "/media/a b": true, "/home/me/disk": true, "/home/me": false, "/home/me/": false, "/": false, "/mnt": false, "/mnt/": false, "/etc/x": false, "/mnt/../etc": false, "/mnt/a\nb": false, "mnt/a": false, "/home": false} {
		if okMount(dir) != want {
			t.Error(dir)
		}
	}
	for o, want := range map[string]bool{"defaults,nofail": true, "": false, "a b": false, "a\t0 0": false, "x#": false} {
		if okOptions(o) != want {
			t.Error(o)
		}
	}
}

type worn struct{ io.ReaderAt }

func (w worn) ReadAt(p []byte, at int64) (int, error) {
	if at <= 8192 && at+int64(len(p)) > 8192 {
		return 0, syscall.EIO
	}
	return w.ReaderAt.ReadAt(p, at)
}

func TestImagesOfWornDrivesAndOfTheWrongSize(t *testing.T) {
	data := bytes.Repeat([]byte("sell"), 300<<10)
	var out bytes.Buffer
	bad, err := copyDevice(context.Background(), &out, worn{bytes.NewReader(data)}, uint64(len(data)), paced(nil))
	want := bytes.Clone(data)
	clear(want[8192:12288])
	if err != nil || bad != 4096 || !bytes.Equal(out.Bytes(), want) {
		t.Fatal(bad, err)
	}
	ctx, stop := context.WithCancel(context.Background())
	stop()
	if _, err := copyDevice(ctx, io.Discard, bytes.NewReader(data), 10, paced(nil)); !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}
	out.Reset()
	if err := copyImage(context.Background(), &out, bytes.NewReader(data), uint64(len(data)), 0, paced(nil)); err != nil || !bytes.Equal(out.Bytes(), data) {
		t.Fatal(err)
	}
	if err := copyImage(context.Background(), io.Discard, bytes.NewReader(data), uint64(len(data))-1, 0, paced(nil)); !errors.Is(err, ErrTooBig) {
		t.Fatal(err)
	}
}

func TestThePackedSizeIsKnownBeforeWriting(t *testing.T) {
	name := filepath.Join(t.TempDir(), "a.img")
	if err := os.WriteFile(name, make([]byte, 5<<20), 0o600); err != nil {
		t.Fatal(err)
	}
	for ext, argv := range map[string][]string{".gz": {"gzip", "-k"}, ".xz": {"xz", "-k"}, ".bz2": {"bzip2", "-k"}, ".zst": {"zstd", "-q"}} {
		if _, err := exec.LookPath(argv[0]); err != nil {
			t.Log(argv[0], "is missing")
			continue
		}
		if raw, err := exec.Command(argv[0], append(argv[1:], name)...).CombinedOutput(); err != nil {
			t.Fatal(ext, string(raw))
		}
		if n, err := unpackedSize(t.Context(), name+ext, 6<<20); err != nil || n != 5<<20 {
			t.Error(ext, n, err)
		}
		if n, err := unpackedSize(t.Context(), name+ext, 1<<20); err != nil || n <= 1<<20 {
			t.Error(ext, "too big goes unseen", n, err)
		}
		if err := os.WriteFile(name+ext, []byte("not packed"), 0o600); err != nil {
			t.Fatal(err)
		}
		if _, err := unpackedSize(t.Context(), name+ext, 6<<20); err == nil {
			t.Error(ext, "a broken image is not refused")
		}
	}
}

func TestErrorsHaveACode(t *testing.T) {
	for _, k := range []struct {
		err  error
		want string
	}{{fmt.Errorf("x: %w", ErrProtected), "protected"}, {ErrShrink, "shrink"}, {dbus.Error{Name: "org.freedesktop.UDisks2.Error.DeviceBusy"}, "busy"},
		{dbus.Error{Name: "org.freedesktop.UDisks2.Error.NotAuthorizedDismissed"}, "denied"}, {dbus.Error{Name: "org.freedesktop.UDisks2.Error.Failed", Body: []any{"Error unlocking /dev/x: No key available with this passphrase."}}, "passphrase"},
		{dbus.Error{Name: "org.freedesktop.UDisks2.Error.Cancelled"}, "cancelled"}, {dbus.Error{Name: "org.freedesktop.UDisks2.Error.Failed", Body: []any{"Setting the label of filesystem 'f2fs' is not supported."}}, "unsupported"}, {ErrNoTool, "notool"}, {ErrDamaged, "damaged"}, {errors.New("x"), "failed"}} {
		if got := errCode(k.err); got != k.want {
			t.Errorf("%v: %s", k.err, got)
		}
	}
}

func TestAResizeFollowsWhatTheFileSystemCanDo(t *testing.T) {
	const ext4, btrfs, xfs, vfat = 22, 24, 20, 6
	for _, k := range []struct {
		mode          uint64
		grow, mounted bool
		want          resizeMethod
	}{
		{ext4, true, true, resizeAsIs}, {ext4, false, true, resizeUnmounted}, {ext4, false, false, resizeAsIs},
		{btrfs, true, true, resizeAsIs}, {btrfs, false, true, resizeAsIs}, {btrfs, true, false, resizeMounting}, {btrfs, false, false, resizeMounting},
		{xfs, false, true, resizeNever}, {xfs, false, false, resizeNever}, {xfs, true, true, resizeAsIs}, {xfs, true, false, resizeAsIs},
		{vfat, true, true, resizeUnmounted}, {vfat, true, false, resizeAsIs}, {0, true, false, resizeNever},
	} {
		if got := resizeWay(k.mode, k.grow, k.mounted); got != k.want {
			t.Error(k, got)
		}
	}
}

func TestAFailedCheckAfterTheResizeDoesNotSayNothingChanged(t *testing.T) {
	if err := checkedAfter(nil); err != nil {
		t.Fatal(err)
	}
	for _, e := range []error{ErrDamaged, ErrInUse, errors.New("no ntfsfix")} {
		if got := errCode(checkedAfter(e)); got != "unchecked" {
			t.Fatalf("%v: %s", e, got)
		}
	}
}

func TestTheBootFlagOfEachTableIsSetAndTheOthersAreKept(t *testing.T) {
	high := uint64(1)<<60 | 1<<63
	for _, x := range []struct {
		table     string
		now, want uint64
		boot, was bool
	}{{"dos", 0, 128, true, false}, {"dos", 128, 0, false, true}, {"gpt", 1, 5, true, false}, {"gpt", high, high | 4, true, false}, {"gpt", high | 5, high | 1, false, true}, {"gpt", high | 4, high | 4, true, true}, {"dos", 4, 132, true, false}} {
		if isBootable(x.table, x.now) != x.was {
			t.Fatalf("%+v read wrong", x)
		}
		if got, err := bootFlags(x.table, x.now, x.boot); err != nil || got != x.want {
			t.Fatalf("%+v: %d %v", x, got, err)
		}
	}
	if _, err := bootFlags("", 0, true); err != ErrUnsupported {
		t.Fatal(err)
	}
}
