package disks

import (
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"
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
	markBootable(snap)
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
	if err := c.allowed(objPath); err != nil {
		return "", err
	}
	var mp string
	err := c.at(objPath).Call("org.freedesktop.UDisks2.Filesystem.Mount", 0, emptyOpts()).Store(&mp)
	return mp, err
}

func (c *Client) allowed(objPath string) error {
	snap, err := c.Snapshot()
	if err != nil {
		return err
	}
	b, ok := snap.Blocks[objPath]
	if !ok {
		return ErrNotFound
	}
	return CheckOnlyEnv(c.onlyEnv, backing(snap, b).Device)
}

func (c *Client) Unmount(objPath string) error {
	if _, _, err := c.writableBlock(objPath); err != nil {
		return err
	}
	return c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Filesystem.Unmount", 0, emptyOpts()).Err
}

func (c *Client) PowerOff(drivePath string, eject bool) error {
	d, err := c.drive(drivePath)
	if err != nil {
		return err
	}
	if d.Protected {
		return ErrProtected
	}
	snap, err := c.Snapshot()
	if err != nil {
		return err
	}
	for _, v := range snap.Views {
		if v.Block.Drive == drivePath {
			if _, err := c.release(v.Block.Path); err != nil {
				return err
			}
		}
	}
	method := "PowerOff"
	if eject {
		method = "Eject"
	}
	return c.at(drivePath).Call("org.freedesktop.UDisks2.Drive."+method, 0, emptyOpts()).Err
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
	if _, err := c.release(objPath); err != nil {
		return err
	}
	return c.at(objPath).Call("org.freedesktop.UDisks2.Loop.Delete", 0, emptyOpts()).Err
}

func (c *Client) FormatDisk(objPath, scheme, erase string, g Guard) error {
	if scheme != "gpt" && scheme != "dos" && scheme != "empty" || !erases[erase] {
		return ErrInvalid
	}
	snap, b, err := c.take(objPath, g)
	if err != nil {
		return err
	}
	opts := teardown(snap, b, emptyOpts())
	if erase != "" {
		opts["erase"] = dbus.MakeVariant(erase)
	}
	return c.at(objPath).Call("org.freedesktop.UDisks2.Block.Format", 0, scheme, opts).Err
}

func teardown(snap *Snapshot, b *Block, opts map[string]dbus.Variant) map[string]dbus.Variant {
	for _, x := range append(inside(snap, b), b) {
		if x.HasFstab || x.HasCrypttab || x.childConf {
			opts["tear-down"] = dbus.MakeVariant(true)
			break
		}
	}
	return opts
}

var erases = map[string]bool{"": true, "zero": true, "ata-secure-erase": true, "ata-secure-erase-enhanced": true}

func buildFormatOpts(fsType, label string, luks bool, passphrase string, erase string, partition bool) map[string]dbus.Variant {
	opts := emptyOpts()
	opts["update-partition-type"] = dbus.MakeVariant(partition)
	if label != "" {
		opts["label"] = dbus.MakeVariant(label)
	}
	if erase == "zero" {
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

func (c *Client) FormatPartition(objPath, fsType, label string, luks bool, passphrase string, erase string, g Guard) error {
	if !allowedFS[fsType] {
		return ErrInvalid
	}
	if luks && passphrase == "" {
		return ErrInvalid
	}
	if err := c.formattable(fsType); err != nil {
		return err
	}
	snap, b, err := c.take(objPath, g)
	if err != nil {
		return err
	}
	opts := teardown(snap, b, buildFormatOpts(fsType, label, luks, passphrase, erase, b.IsPartition))
	return c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Block.Format", 0, fsType, opts).Err
}

func (c *Client) CreatePartition(tablePath string, offset, size uint64, partType, name, kind, fsType, label string, luks bool, passphrase string, erase string, g Guard) (string, error) {
	if size == 0 {
		return "", ErrInvalid
	}
	opts := emptyOpts()
	switch kind {
	case "":
	case "primary", "extended", "logical":
		opts["partition-type"] = dbus.MakeVariant(kind)
	default:
		return "", ErrInvalid
	}
	if _, _, err := c.guardedBlock(tablePath, g); err != nil {
		return "", err
	}
	var created dbus.ObjectPath
	obj := c.conn.Object(udisksBus, dbus.ObjectPath(tablePath))
	if fsType == "" {
		if err := obj.Call("org.freedesktop.UDisks2.PartitionTable.CreatePartition", 0, offset, size, partType, name, opts).Store(&created); err != nil {
			return "", err
		}
		return string(created), nil
	}
	if !allowedFS[fsType] || (luks && passphrase == "") {
		return "", ErrInvalid
	}
	if err := c.formattable(fsType); err != nil {
		return "", err
	}
	fopts := buildFormatOpts(fsType, label, luks, passphrase, erase, true)
	if err := obj.Call("org.freedesktop.UDisks2.PartitionTable.CreatePartitionAndFormat", 0, offset, size, partType, name, opts, fsType, fopts).Store(&created); err != nil {
		return "", err
	}
	return string(created), nil
}

func (c *Client) DeletePartition(objPath string, g Guard) error {
	snap, b, err := c.take(objPath, g)
	if err != nil {
		return err
	}
	opts := teardown(snap, b, emptyOpts())
	return c.at(objPath).Call("org.freedesktop.UDisks2.Partition.Delete", 0, opts).Err
}

var bootBits = map[string]uint64{"dos": 1 << 7, "gpt": 1 << 2}

func isBootable(table string, flags uint64) bool { return flags&bootBits[table] != 0 }

func bootFlags(table string, flags uint64, boot bool) (uint64, error) {
	bit, ok := bootBits[table]
	if !ok {
		return flags, ErrUnsupported
	}
	if boot {
		return flags | bit, nil
	}
	return flags &^ bit, nil
}

func tableOf(snap *Snapshot, b *Block) string {
	if t := snap.Blocks[b.PartTable]; t != nil {
		return t.TableType
	}
	return ""
}

func (c *Client) EditPartition(objPath string, name, partType *string, boot *bool, label *string, g Guard) error {
	snap, b, err := c.guardedBlock(objPath, g)
	if err != nil {
		return err
	}
	flags := b.PartFlags
	if boot != nil {
		if flags, err = bootFlags(tableOf(snap, b), b.PartFlags, *boot); err != nil {
			return err
		}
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
	if flags != b.PartFlags {
		if err := obj.Call("org.freedesktop.UDisks2.Partition.SetFlags", 0, flags, emptyOpts()).Err; err != nil {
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
	if newSize < 1<<20 {
		return ErrInvalid
	}
	_, b, err := c.guardedBlock(objPath, g)
	if err != nil {
		return err
	}
	if !b.IsPartition || b.IsContainer {
		return ErrInvalid
	}
	resizePart := func(size uint64) error {
		return c.at(objPath).Call("org.freedesktop.UDisks2.Partition.Resize", 0, size, emptyOpts()).Err
	}
	grow := newSize >= b.Size
	if !b.HasFilesystem {
		if !grow && (b.IdUsage != "" || b.IdType != "") {
			return ErrShrink
		}
		return resizePart(newSize)
	}
	if b.IdType == "f2fs" {
		return ErrUnsupported
	}
	var can struct {
		Avail bool
		Mode  uint64
		Tool  string
	}
	if err := c.conn.Object(udisksBus, udisksManager).Call("org.freedesktop.UDisks2.Manager.CanResize", 0, b.IdType).Store(&can); err != nil {
		return ErrUnsupported
	}
	how := resizeWay(can.Mode, grow, len(b.MountPoints) > 0)
	if how == resizeNever {
		return ErrUnsupported
	}
	if !can.Avail {
		return ErrNoTool
	}
	repair := func() error {
		var clean bool
		err := c.at(objPath).Call("org.freedesktop.UDisks2.Filesystem.Repair", 0, emptyOpts()).Store(&clean)
		if err == nil && !clean {
			return ErrDamaged
		}
		return err
	}
	work := func() error {
		resizeFS := func(size uint64) error {
			err := c.at(objPath).Call("org.freedesktop.UDisks2.Filesystem.Resize", 0, size, emptyOpts()).Err
			if err == nil && b.IdType == "ntfs" {
				err = checkedAfter(repair())
			}
			return err
		}
		if strings.HasPrefix(b.IdType, "ext") && (how != resizeAsIs || len(b.MountPoints) == 0) {
			if err := repair(); err != nil {
				return err
			}
		}
		if grow {
			if err := resizePart(newSize); err != nil {
				return err
			}
			return resizeFS(0)
		}
		if err := resizeFS(newSize); err != nil {
			return err
		}
		return resizePart(newSize)
	}
	switch how {
	case resizeUnmounted:
		return c.unmounted(objPath, work)
	case resizeMounting:
		if _, err := c.Mount(objPath); err != nil {
			return err
		}
		return errors.Join(work(), c.Unmount(objPath))
	}
	return work()
}

func checkedAfter(repaired error) error {
	if repaired == nil {
		return nil
	}
	return fmt.Errorf("%w: %v", ErrUnchecked, repaired)
}

type resizeMethod int

const (
	resizeNever resizeMethod = iota
	resizeAsIs
	resizeUnmounted
	resizeMounting
)

func resizeWay(mode uint64, grow, mounted bool) resizeMethod {
	offline, online := mode&2 != 0, mode&8 != 0
	if grow {
		offline, online = mode&4 != 0, mode&16 != 0
	}
	switch {
	case mounted && online || !mounted && offline:
		return resizeAsIs
	case offline:
		return resizeUnmounted
	case online:
		return resizeMounting
	}
	return resizeNever
}

func (c *Client) formattable(fsType string) error {
	can, err := c.CanFormat(fsType)
	if err != nil {
		return err
	}
	if !can.Available {
		return ErrNoTool
	}
	return nil
}

func (c *Client) CheckFS(objPath string) (bool, error) {
	var ok bool
	err := c.unmounted(objPath, func() error {
		return c.at(objPath).Call("org.freedesktop.UDisks2.Filesystem.Check", 0, emptyOpts()).Store(&ok)
	})
	return ok, err
}

func (c *Client) RepairFS(objPath string, g Guard) (bool, error) {
	if _, _, err := c.guardedBlock(objPath, g); err != nil {
		return false, err
	}
	var ok bool
	err := c.unmounted(objPath, func() error {
		return c.at(objPath).Call("org.freedesktop.UDisks2.Filesystem.Repair", 0, emptyOpts()).Store(&ok)
	})
	return ok, err
}

func (c *Client) TakeOwnership(objPath string, inside bool, g Guard) error {
	if _, _, err := c.guardedBlock(objPath, g); err != nil {
		return err
	}
	opts := emptyOpts()
	opts["recursive"] = dbus.MakeVariant(inside)
	return c.at(objPath).Call("org.freedesktop.UDisks2.Filesystem.TakeOwnership", 0, opts).Err
}

func (c *Client) Unlock(objPath, passphrase string) (string, error) {
	if passphrase == "" {
		return "", ErrInvalid
	}
	if err := c.allowed(objPath); err != nil {
		return "", err
	}
	var clear dbus.ObjectPath
	if err := c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Encrypted.Unlock", 0, passphrase, emptyOpts()).Store(&clear); err != nil {
		return "", err
	}
	return string(clear), nil
}

func (c *Client) Lock(objPath string) error {
	_, err := c.release(objPath)
	return err
}

func (c *Client) ChangePassphrase(objPath, oldPass, newPass string, g Guard) error {
	if oldPass == "" || newPass == "" {
		return ErrInvalid
	}
	if _, _, err := c.guardedBlock(objPath, g); err != nil {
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
	if err := c.allowed(objPath); err != nil {
		return err
	}
	return c.conn.Object(udisksBus, dbus.ObjectPath(objPath)).Call("org.freedesktop.UDisks2.Swapspace.Stop", 0, emptyOpts()).Err
}

func (c *Client) SmartDetail(drivePath string) (SmartInfo, error) {
	d, err := c.drive(drivePath)
	if err != nil {
		return SmartInfo{}, err
	}
	obj := c.at(drivePath)
	iface := "org.freedesktop.UDisks2.Drive.Ata"
	if d.Smart.Kind == "nvme" {
		iface = "org.freedesktop.UDisks2.NVMe.Controller"
	}
	if d.Smart.Kind != "" && obj.Call(iface+".SmartUpdate", 0, emptyOpts()).Err == nil {
		if d, err = c.drive(drivePath); err != nil {
			return SmartInfo{}, err
		}
	}
	if d.Smart.Kind == "ata" {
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
		var raw map[string]dbus.Variant
		if err := obj.Call("org.freedesktop.UDisks2.NVMe.Controller.SmartGetAttributes", 0, emptyOpts()).Store(&raw); err == nil {
			attrs := make([]SmartAttr, 0, len(raw))
			for _, k := range slices.Sorted(maps.Keys(raw)) {
				v := raw[k]
				if n, ok := number(v); ok {
					attrs = append(attrs, SmartAttr{Name: k, Pretty: n})
				}
			}
			d.Smart.Attributes = attrs
		}
	}
	return d.Smart, nil
}

func number(v dbus.Variant) (int64, bool) {
	switch x := v.Value().(type) {
	case byte:
		return int64(x), true
	case uint16:
		return int64(x), true
	case uint32:
		return int64(x), true
	case uint64:
		return int64(min(x, 1<<53)), true
	case int32:
		return int64(x), true
	case int64:
		return x, true
	}
	return 0, false
}

func (c *Client) SmartTest(drivePath, kind string) error {
	d, err := c.drive(drivePath)
	if err != nil {
		return err
	}
	iface := "org.freedesktop.UDisks2.Drive.Ata"
	if d.Smart.Kind == "nvme" {
		iface = "org.freedesktop.UDisks2.NVMe.Controller"
	}
	switch kind {
	case "enable":
		if d.Smart.Kind != "ata" {
			return ErrUnsupported
		}
		return c.at(drivePath).Call(iface+".SmartSetEnabled", 0, true, emptyOpts()).Err
	case "abort":
		return c.at(drivePath).Call(iface+".SmartSelftestAbort", 0, emptyOpts()).Err
	case "short", "extended":
		return c.at(drivePath).Call(iface+".SmartSelftestStart", 0, kind, emptyOpts()).Err
	}
	return ErrInvalid
}

func (c *Client) Standby(drivePath string) error {
	d, err := c.drive(drivePath)
	if err != nil {
		return err
	}
	if d.Protected {
		return ErrProtected
	}
	return c.at(drivePath).Call("org.freedesktop.UDisks2.Drive.Ata.PmStandby", 0, emptyOpts()).Err
}

func (c *Client) DriveConfig(drivePath string, writeCache *bool, standby, apm, aam *int32) error {
	if _, err := c.drive(drivePath); err != nil {
		return err
	}
	v, err := c.at(drivePath).GetProperty("org.freedesktop.UDisks2.Drive.Configuration")
	if err != nil {
		return err
	}
	conf, _ := v.Value().(map[string]dbus.Variant)
	if conf == nil {
		conf = emptyOpts()
	}
	for _, k := range []struct {
		key  string
		n    *int32
		most int32
	}{{"ata-pm-standby", standby, 255}, {"ata-apm-level", apm, 255}, {"ata-aam-level", aam, 254}} {
		if k.n == nil {
			continue
		}
		if *k.n > k.most {
			return ErrInvalid
		}
		if *k.n < 0 {
			delete(conf, k.key)
		} else {
			conf[k.key] = dbus.MakeVariant(*k.n)
		}
	}
	if writeCache != nil {
		conf["ata-write-cache-enabled"] = dbus.MakeVariant(*writeCache)
	}
	return c.at(drivePath).Call("org.freedesktop.UDisks2.Drive.SetConfiguration", 0, conf, emptyOpts()).Err
}
