package disks

import (
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"

	"github.com/godbus/dbus/v5"
)

const (
	udisksBus     = "org.freedesktop.UDisks2"
	udisksRoot    = dbus.ObjectPath("/org/freedesktop/UDisks2")
	udisksManager = dbus.ObjectPath("/org/freedesktop/UDisks2/Manager")
)

type Client struct {
	conn    *dbus.Conn
	onlyEnv string
}

func NewClient(conn *dbus.Conn, onlyEnv string) *Client {
	return &Client{conn: conn, onlyEnv: strings.TrimSpace(onlyEnv)}
}

func emptyOpts() map[string]dbus.Variant {
	return map[string]dbus.Variant{}
}

func (c *Client) Snapshot() (*Snapshot, error) {
	var objs map[dbus.ObjectPath]map[string]map[string]dbus.Variant
	obj := c.conn.Object(udisksBus, udisksRoot)
	if err := obj.Call("org.freedesktop.DBus.ObjectManager.GetManagedObjects", 0).Store(&objs); err != nil {
		return nil, err
	}
	snap := ParseManagedObjects(objs)
	snap.Only = c.onlyEnv
	mounts, _ := os.ReadFile("/proc/mounts")
	swaps, _ := os.ReadFile("/proc/swaps")
	MarkProtected(snap, string(mounts), string(swaps), ReadSysSlaves())
	return snap, nil
}

func (c *Client) writableBlock(objPath string) (*Snapshot, *Block, error) {
	snap, err := c.Snapshot()
	if err != nil {
		return nil, nil, err
	}
	b, err := VerifyWritable(snap, objPath, c.onlyEnv)
	if err != nil {
		return nil, nil, err
	}
	return snap, b, nil
}

func (c *Client) guardedBlock(objPath string, g Guard) (*Snapshot, *Block, error) {
	snap, b, err := c.writableBlock(objPath)
	if err != nil {
		return nil, nil, err
	}
	if err := VerifyGuard(b, g); err != nil {
		return nil, nil, err
	}
	return snap, b, nil
}

type FormatCapability struct {
	Type      string `json:"type"`
	Available bool   `json:"available"`
	Missing   string `json:"missing,omitempty"`
	Package   string `json:"package,omitempty"`
}

func (c *Client) CanFormat(fsType string) (FormatCapability, error) {
	var res struct {
		Avail bool
		Tool  string
	}
	obj := c.conn.Object(udisksBus, udisksManager)
	if err := obj.Call("org.freedesktop.UDisks2.Manager.CanFormat", 0, fsType).Store(&res); err != nil {
		return FormatCapability{}, err
	}
	out := FormatCapability{Type: fsType, Available: res.Avail}
	if !res.Avail && res.Tool != "" {
		out.Missing = res.Tool
		out.Package = MissingPackage(res.Tool)
	}
	return out, nil
}

func (c *Client) Mount(objPath string) (string, error) {
	var mp string
	err := c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Filesystem.Mount", 0, emptyOpts()).Store(&mp)
	return mp, err
}

func (c *Client) Unmount(objPath string) error {
	if _, _, err := c.writableBlock(objPath); err != nil {
		return err
	}
	return c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Filesystem.Unmount", 0, emptyOpts()).Err
}

func (c *Client) PowerOff(drivePath string) error {
	snap, err := c.Snapshot()
	if err != nil {
		return err
	}
	d, ok := snap.Drives[drivePath]
	if !ok {
		return ErrNotFound
	}
	if d.Protected {
		return ErrProtected
	}
	if c.onlyEnv != "" {
		allowed := false
		for _, b := range snap.Blocks {
			if b.Drive == drivePath && CheckOnlyEnv(c.onlyEnv, b.Device) == nil {
				allowed = true
				break
			}
		}
		if !allowed {
			return ErrNotAllowed
		}
	}
	return c.conn.Object(udisksBus, dbus.ObjectPath(drivePath)).Call("org.freedesktop.UDisks2.Drive.PowerOff", 0, emptyOpts()).Err
}

func (c *Client) LoopAttach(imgPath string, readOnly bool) (string, error) {
	if !filepath.IsAbs(imgPath) {
		return "", ErrInvalid
	}
	flags := os.O_RDWR
	if readOnly {
		flags = os.O_RDONLY
	}
	f, err := os.OpenFile(imgPath, flags, 0)
	if err != nil {
		return "", err
	}
	defer f.Close()
	opts := emptyOpts()
	if readOnly {
		opts["read-only"] = dbus.MakeVariant(true)
	}
	var out dbus.ObjectPath
	if err := c.conn.Object(udisksBus, udisksManager).Call("org.freedesktop.UDisks2.Manager.LoopSetup", 0, dbus.UnixFD(f.Fd()), opts).Store(&out); err != nil {
		return "", err
	}
	return string(out), nil
}

func (c *Client) LoopDetach(objPath string) error {
	if _, _, err := c.writableBlock(objPath); err != nil {
		return err
	}
	return c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Loop.Delete", 0, emptyOpts()).Err
}

func (c *Client) FormatDisk(objPath, scheme string, eraseZero bool, g Guard) error {
	if scheme != "gpt" && scheme != "dos" && scheme != "empty" {
		return ErrInvalid
	}
	if _, _, err := c.guardedBlock(objPath, g); err != nil {
		return err
	}
	opts := emptyOpts()
	if eraseZero {
		opts["erase"] = dbus.MakeVariant("zero")
	}
	return c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Block.Format", 0, scheme, opts).Err
}

func buildFormatOpts(fsType, label string, luks bool, passphrase string, eraseZero bool) map[string]dbus.Variant {
	opts := emptyOpts()
	if label != "" {
		opts["label"] = dbus.MakeVariant(label)
	}
	if eraseZero {
		opts["erase"] = dbus.MakeVariant("zero")
	}
	if fsType == "ext4" || fsType == "btrfs" || fsType == "xfs" || fsType == "f2fs" {
		opts["take-ownership"] = dbus.MakeVariant(true)
	}
	if luks && passphrase != "" {
		opts["encrypt.passphrase"] = dbus.MakeVariant(passphrase)
		opts["encrypt.type"] = dbus.MakeVariant("luks2")
	}
	return opts
}

var allowedFS = map[string]bool{
	"ext4":  true,
	"btrfs": true,
	"xfs":   true,
	"vfat":  true,
	"exfat": true,
	"ntfs":  true,
	"f2fs":  true,
	"swap":  true,
	"empty": true,
}

func (c *Client) FormatPartition(objPath, fsType, label string, luks bool, passphrase string, eraseZero bool, g Guard) error {
	if !allowedFS[fsType] {
		return ErrInvalid
	}
	if luks && passphrase == "" {
		return ErrInvalid
	}
	if _, _, err := c.guardedBlock(objPath, g); err != nil {
		return err
	}
	opts := buildFormatOpts(fsType, label, luks, passphrase, eraseZero)
	return c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Block.Format", 0, fsType, opts).Err
}

func (c *Client) CreatePartition(tablePath string, offset, size uint64, partType, name, fsType, label string, luks bool, passphrase string, eraseZero bool, g Guard) (string, error) {
	if size == 0 {
		return "", ErrInvalid
	}
	if _, _, err := c.guardedBlock(tablePath, g); err != nil {
		return "", err
	}
	var created dbus.ObjectPath
	obj := c.conn.Object(udisksBus, dbus.ObjectPath(tablePath))
	if fsType == "" {
		if err := obj.Call("org.freedesktop.UDisks2.PartitionTable.CreatePartition", 0, offset, size, partType, name, emptyOpts()).Store(&created); err != nil {
			return "", err
		}
		return string(created), nil
	}
	if !allowedFS[fsType] || (luks && passphrase == "") {
		return "", ErrInvalid
	}
	fopts := buildFormatOpts(fsType, label, luks, passphrase, eraseZero)
	if err := obj.Call("org.freedesktop.UDisks2.PartitionTable.CreatePartitionAndFormat", 0, offset, size, partType, name, emptyOpts(), fsType, fopts).Store(&created); err != nil {
		return "", err
	}
	return string(created), nil
}

func (c *Client) DeletePartition(objPath string, g Guard) error {
	if _, _, err := c.guardedBlock(objPath, g); err != nil {
		return err
	}
	return c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Partition.Delete", 0, emptyOpts()).Err
}

func (c *Client) EditPartition(objPath string, name, partType *string, flags *uint64, label *string) error {
	if _, _, err := c.writableBlock(objPath); err != nil {
		return err
	}
	obj := c.conn.Object(udisksBus, dbus.ObjectPath(objPath))
	if name != nil {
		if err := obj.Call("org.freedesktop.UDisks2.Partition.SetName", 0, *name, emptyOpts()).Err; err != nil {
			return err
		}
	}
	if partType != nil {
		if err := obj.Call("org.freedesktop.UDisks2.Partition.SetType", 0, *partType, emptyOpts()).Err; err != nil {
			return err
		}
	}
	if flags != nil {
		if err := obj.Call("org.freedesktop.UDisks2.Partition.SetFlags", 0, *flags, emptyOpts()).Err; err != nil {
			return err
		}
	}
	if label != nil {
		if err := obj.Call("org.freedesktop.UDisks2.Filesystem.SetLabel", 0, *label, emptyOpts()).Err; err != nil {
			return err
		}
	}
	return nil
}

func (c *Client) ResizePartition(objPath string, newSize uint64, g Guard) error {
	if newSize == 0 {
		return ErrInvalid
	}
	_, b, err := c.guardedBlock(objPath, g)
	if err != nil {
		return err
	}
	obj := c.conn.Object(udisksBus, dbus.ObjectPath(objPath))
	if b.HasFilesystem && newSize < b.Size {
		if err := obj.Call("org.freedesktop.UDisks2.Filesystem.Resize", 0, newSize, emptyOpts()).Err; err != nil {
			return err
		}
		return obj.Call("org.freedesktop.UDisks2.Partition.Resize", 0, newSize, emptyOpts()).Err
	}
	if err := obj.Call("org.freedesktop.UDisks2.Partition.Resize", 0, newSize, emptyOpts()).Err; err != nil {
		return err
	}
	if b.HasFilesystem {
		return obj.Call("org.freedesktop.UDisks2.Filesystem.Resize", 0, uint64(0), emptyOpts()).Err
	}
	return nil
}

func (c *Client) CheckFS(objPath string) (bool, error) {
	if _, _, err := c.writableBlock(objPath); err != nil {
		return false, err
	}
	var ok bool
	err := c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Filesystem.Check", 0, emptyOpts()).Store(&ok)
	return ok, err
}

func (c *Client) RepairFS(objPath string) (bool, error) {
	if _, _, err := c.writableBlock(objPath); err != nil {
		return false, err
	}
	var ok bool
	err := c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Filesystem.Repair", 0, emptyOpts()).Store(&ok)
	return ok, err
}

func (c *Client) TakeOwnership(objPath string) error {
	if _, _, err := c.writableBlock(objPath); err != nil {
		return err
	}
	return c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Filesystem.TakeOwnership", 0, emptyOpts()).Err
}

func (c *Client) Unlock(objPath, passphrase string) (string, error) {
	if passphrase == "" {
		return "", ErrInvalid
	}
	var clear dbus.ObjectPath
	if err := c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Encrypted.Unlock", 0, passphrase, emptyOpts()).Store(&clear); err != nil {
		return "", err
	}
	return string(clear), nil
}

func (c *Client) Lock(objPath string) error {
	if _, _, err := c.writableBlock(objPath); err != nil {
		return err
	}
	return c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Encrypted.Lock", 0, emptyOpts()).Err
}

func (c *Client) ChangePassphrase(objPath, oldPass, newPass string) error {
	if oldPass == "" || newPass == "" {
		return ErrInvalid
	}
	if _, _, err := c.writableBlock(objPath); err != nil {
		return err
	}
	return c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Encrypted.ChangePassphrase", 0, oldPass, newPass, emptyOpts()).Err
}

func (c *Client) SwapStart(objPath string) error {
	if _, _, err := c.writableBlock(objPath); err != nil {
		return err
	}
	return c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Swapspace.Start", 0, emptyOpts()).Err
}

func (c *Client) SwapStop(objPath string) error {
	if _, _, err := c.writableBlock(objPath); err != nil {
		return err
	}
	return c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Swapspace.Stop", 0, emptyOpts()).Err
}

func (c *Client) SetCrypttab(objPath string, enable bool) error {
	_, b, err := c.writableBlock(objPath)
	if err != nil {
		return err
	}
	if !b.IsEncrypted || b.IdUUID == "" {
		return ErrInvalid
	}
	item := []any{
		"crypttab",
		map[string]dbus.Variant{
			"name":            dbus.MakeVariant([]byte("luks-" + b.IdUUID + "\x00")),
			"device":          dbus.MakeVariant([]byte("UUID=" + b.IdUUID + "\x00")),
			"passphrase-path": dbus.MakeVariant([]byte("\x00")),
			"options":         dbus.MakeVariant([]byte("nofail\x00")),
		},
	}
	obj := c.conn.Object(udisksBus, dbus.ObjectPath(objPath))
	if enable {
		return obj.Call("org.freedesktop.UDisks2.Block.AddConfigurationItem", 0, item, emptyOpts()).Err
	}
	return obj.Call("org.freedesktop.UDisks2.Block.RemoveConfigurationItem", 0, item, emptyOpts()).Err
}

func (c *Client) SmartDetail(drivePath string) (SmartInfo, error) {
	snap, err := c.Snapshot()
	if err != nil {
		return SmartInfo{}, err
	}
	d, ok := snap.Drives[drivePath]
	if !ok {
		return SmartInfo{}, ErrNotFound
	}
	obj := c.conn.Object(udisksBus, dbus.ObjectPath(drivePath))
	if d.Smart.Kind == "ata" {
		_ = obj.Call("org.freedesktop.UDisks2.Drive.Ata.SmartUpdate", 0, emptyOpts()).Err
		var raw []struct {
			ID         byte
			Name       string
			Flags      uint16
			Value      int32
			Worst      int32
			Threshold  int32
			Pretty     int64
			PrettyUnit int32
			Expansion  map[string]dbus.Variant
		}
		if err := obj.Call("org.freedesktop.UDisks2.Drive.Ata.SmartGetAttributes", 0, emptyOpts()).Store(&raw); err == nil {
			attrs := make([]SmartAttr, 0, len(raw))
			for _, a := range raw {
				attrs = append(attrs, SmartAttr{
					ID:         int(a.ID),
					Name:       a.Name,
					Value:      int(a.Value),
					Worst:      int(a.Worst),
					Threshold:  int(a.Threshold),
					Pretty:     a.Pretty,
					PrettyUnit: int(a.PrettyUnit),
					Failing:    a.Threshold > 0 && a.Value <= a.Threshold,
				})
			}
			d.Smart.Attributes = attrs
		}
	} else if d.Smart.Kind == "nvme" {
		_ = obj.Call("org.freedesktop.UDisks2.NVMe.Controller.SmartUpdate", 0, emptyOpts()).Err
		var raw map[string]dbus.Variant
		if err := obj.Call("org.freedesktop.UDisks2.NVMe.Controller.SmartGetAttributes", 0, emptyOpts()).Store(&raw); err == nil {
			attrs := make([]SmartAttr, 0, len(raw))
			for k, v := range raw {
				attrs = append(attrs, SmartAttr{Name: k, Pretty: i64Val(map[string]dbus.Variant{k: v}, k)})
			}
			d.Smart.Attributes = attrs
		}
	}
	return d.Smart, nil
}

func (c *Client) SmartTest(drivePath, kind string) error {
	snap, err := c.Snapshot()
	if err != nil {
		return err
	}
	d, ok := snap.Drives[drivePath]
	if !ok {
		return ErrNotFound
	}
	obj := c.conn.Object(udisksBus, dbus.ObjectPath(drivePath))
	iface := "org.freedesktop.UDisks2.Drive.Ata"
	if d.Smart.Kind == "nvme" {
		iface = "org.freedesktop.UDisks2.NVMe.Controller"
	}
	if kind == "abort" {
		return obj.Call(iface+".SmartSelftestAbort", 0, emptyOpts()).Err
	}
	if kind != "short" && kind != "extended" {
		return ErrInvalid
	}
	return obj.Call(iface+".SmartSelftestStart", 0, kind, emptyOpts()).Err
}

func (c *Client) DriveConfig(drivePath string, standbyNow bool, writeCache *bool) error {
	snap, err := c.Snapshot()
	if err != nil {
		return err
	}
	if _, ok := snap.Drives[drivePath]; !ok {
		return ErrNotFound
	}
	obj := c.conn.Object(udisksBus, dbus.ObjectPath(drivePath))
	if standbyNow {
		return obj.Call("org.freedesktop.UDisks2.Drive.Ata.PmStandby", 0, emptyOpts()).Err
	}
	if writeCache != nil {
		cfg := map[string]dbus.Variant{"ata-write-cache-enabled": dbus.MakeVariant(*writeCache)}
		return obj.Call("org.freedesktop.UDisks2.Drive.SetConfiguration", 0, cfg, emptyOpts()).Err
	}
	return ErrInvalid
}

func (c *Client) BackupImage(ctx context.Context, objPath, outFile string, progress func(int64, uint64)) error {
	if !filepath.IsAbs(outFile) {
		return ErrInvalid
	}
	snap, err := c.Snapshot()
	if err != nil {
		return err
	}
	b, ok := snap.Blocks[objPath]
	if !ok {
		return ErrNotFound
	}
	var fd dbus.UnixFD
	if err := c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Block.OpenForBackup", 0, emptyOpts()).Store(&fd); err != nil {
		return err
	}
	src := os.NewFile(uintptr(fd), b.Device)
	defer src.Close()
	dst, err := os.OpenFile(outFile, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	defer dst.Close()
	buf := make([]byte, 1<<20)
	var done int64
	for {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		n, rerr := src.Read(buf)
		if n > 0 {
			if _, werr := dst.Write(buf[:n]); werr != nil {
				return werr
			}
			done += int64(n)
			if progress != nil {
				progress(done, b.Size)
			}
		}
		if errors.Is(rerr, io.EOF) {
			break
		}
		if rerr != nil {
			return rerr
		}
	}
	return dst.Sync()
}

func (c *Client) RestoreImage(ctx context.Context, objPath, inFile string, g Guard, progress func(int64, uint64)) error {
	if !filepath.IsAbs(inFile) {
		return ErrInvalid
	}
	_, b, err := c.guardedBlock(objPath, g)
	if err != nil {
		return err
	}
	src, err := os.Open(inFile)
	if err != nil {
		return err
	}
	defer src.Close()
	st, err := src.Stat()
	if err != nil {
		return err
	}
	if uint64(st.Size()) > b.Size {
		return ErrInvalid
	}
	var fd dbus.UnixFD
	if err := c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Block.OpenForRestore", 0, emptyOpts()).Store(&fd); err != nil {
		return err
	}
	dst := os.NewFile(uintptr(fd), b.Device)
	defer dst.Close()
	buf := make([]byte, 1<<20)
	var done int64
	for {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		n, rerr := src.Read(buf)
		if n > 0 {
			if _, werr := dst.Write(buf[:n]); werr != nil {
				return werr
			}
			done += int64(n)
			if progress != nil {
				progress(done, uint64(st.Size()))
			}
		}
		if errors.Is(rerr, io.EOF) {
			break
		}
		if rerr != nil {
			return rerr
		}
	}
	return dst.Sync()
}

func (c *Client) Benchmark(ctx context.Context, objPath string, writeMode bool, g Guard) (*BenchResult, error) {
	var b *Block
	var err error
	if writeMode {
		_, b, err = c.guardedBlock(objPath, g)
		if err != nil {
			return nil, err
		}
		if len(b.MountPoints) > 0 || b.SwapActive {
			return nil, ErrProtected
		}
	} else {
		snap, serr := c.Snapshot()
		if serr != nil {
			return nil, serr
		}
		var ok bool
		b, ok = snap.Blocks[objPath]
		if !ok {
			return nil, ErrNotFound
		}
	}
	opts := emptyOpts()
	if writeMode {
		opts["writable"] = dbus.MakeVariant(true)
	}
	var fd dbus.UnixFD
	if err := c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Block.OpenForBenchmark", 0, opts).Store(&fd); err != nil {
		return nil, err
	}
	f := os.NewFile(uintptr(fd), b.Device)
	defer f.Close()
	return RunBenchmarkFD(ctx, f, b.Size, writeMode, 16, 4<<20)
}
