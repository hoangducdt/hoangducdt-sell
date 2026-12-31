package disks

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/godbus/dbus/v5"
	"golang.org/x/sys/unix"
)

var (
	ErrBusyTask = errors.New("another disk task is running")
	ErrInUse    = errors.New("device in use")
	ErrTooBig   = errors.New("image larger than the device")
	ErrNoSpace  = errors.New("not enough free space for the image")
	ErrShrink   = errors.New("only a file system can be made smaller")
	ErrExists   = errors.New("a file of that name is already there")
	ErrNoRoot   = errors.New("the disk holding the running system could not be found")
)

func errCode(err error) string {
	for _, k := range []struct {
		err  error
		code string
	}{{ErrProtected, "protected"}, {ErrNotAllowed, "blocked"}, {ErrMismatch, "mismatch"}, {ErrNotFound, "notfound"}, {ErrInvalid, "invalid"},
		{ErrBusyTask, "task"}, {ErrInUse, "busy"}, {ErrTooBig, "toobig"}, {ErrNoSpace, "nospace"}, {ErrShrink, "shrink"}, {ErrExists, "exists"}, {ErrNoRoot, "noroot"}, {ErrUnsupported, "unsupported"}, {ErrNoTool, "notool"}, {ErrDamaged, "damaged"}, {ErrUnchecked, "unchecked"}} {
		if errors.Is(err, k.err) {
			return k.code
		}
	}
	var e dbus.Error
	if errors.As(err, &e) {
		text := strings.ToLower(e.Error())
		switch {
		case strings.HasSuffix(e.Name, ".DeviceBusy") || strings.Contains(text, "target is busy") || strings.Contains(text, "in use"):
			return "busy"
		case strings.HasSuffix(e.Name, ".NotAuthorized") || strings.HasSuffix(e.Name, ".NotAuthorizedDismissed") || strings.HasSuffix(e.Name, ".NotAuthorizedCanObtain"):
			return "denied"
		case strings.HasSuffix(e.Name, ".Cancelled") || strings.Contains(text, "was cancel"):
			return "cancelled"
		case strings.HasSuffix(e.Name, ".NotSupported") || strings.Contains(text, "not supported"):
			return "unsupported"
		case strings.Contains(text, "passphrase") || strings.Contains(text, "error unlocking"):
			return "passphrase"
		}
	}
	return "failed"
}

func backing(snap *Snapshot, b *Block) *Block {
	for n := 0; b.CryptoBackingDevice != "" && n < 8; n++ {
		up, ok := snap.Blocks[b.CryptoBackingDevice]
		if !ok {
			break
		}
		b = up
	}
	return b
}

func inside(snap *Snapshot, b *Block) []*Block {
	var out []*Block
	for _, x := range snap.Blocks {
		if x.PartTable == b.Path || x.CryptoBackingDevice == b.Path || b.IsContainer && x.IsContained && x.PartTable == b.PartTable {
			out = append(out, inside(snap, x)...)
			out = append(out, x)
		}
	}
	return out
}

func (c *Client) at(p string) dbus.BusObject { return c.conn.Object(udisksBus, dbus.ObjectPath(p)) }

func (c *Client) release(objPath string) (bool, error) {
	snap, b, err := c.writableBlock(objPath)
	if err != nil {
		return false, err
	}
	all, mounted := append(inside(snap, b), b), false
	for _, x := range all {
		if _, err := VerifyWritable(snap, x.Path, c.onlyEnv); err != nil {
			return false, err
		}
	}
	for _, x := range all {
		if x.SwapActive {
			if err := c.at(x.Path).Call("org.freedesktop.UDisks2.Swapspace.Stop", 0, emptyOpts()).Err; err != nil {
				return mounted, err
			}
		}
		for range x.MountPoints {
			mounted = true
			if err := c.at(x.Path).Call("org.freedesktop.UDisks2.Filesystem.Unmount", 0, emptyOpts()).Err; err != nil {
				return mounted, err
			}
		}
		if x.CleartextDevice != "" && x.Path != objPath {
			if err := c.at(x.Path).Call("org.freedesktop.UDisks2.Encrypted.Lock", 0, emptyOpts()).Err; err != nil {
				return mounted, err
			}
		}
	}
	if b.CleartextDevice != "" {
		return mounted, c.at(objPath).Call("org.freedesktop.UDisks2.Encrypted.Lock", 0, emptyOpts()).Err
	}
	return mounted, nil
}

func (c *Client) take(objPath string, g Guard) (*Snapshot, *Block, error) {
	if _, _, err := c.guardedBlock(objPath, g); err != nil {
		return nil, nil, err
	}
	if _, err := c.release(objPath); err != nil {
		return nil, nil, err
	}
	snap, b, err := c.guardedBlock(objPath, g)
	if err != nil {
		return nil, nil, err
	}
	if err := stillUsed(append(inside(snap, b), b)); err != nil {
		return nil, nil, err
	}
	return snap, b, nil
}

var sysBlock = "/sys/class/block"

func stillUsed(all []*Block) error {
	for _, x := range all {
		if len(x.MountPoints) > 0 || x.SwapActive || x.CleartextDevice != "" {
			return ErrInUse
		}
		if x.Device == "" {
			continue
		}
		held, err := os.ReadDir(filepath.Join(sysBlock, filepath.Base(x.Device), "holders"))
		if err == nil && len(held) > 0 {
			return fmt.Errorf("%w: %s holds %s", ErrInUse, held[0].Name(), x.Device)
		}
	}
	return nil
}

var renameNew = func(from, to string) error {
	return unix.Renameat2(unix.AT_FDCWD, from, unix.AT_FDCWD, to, unix.RENAME_NOREPLACE)
}

func settle(tmp, out string, replace bool) error {
	if replace {
		return os.Rename(tmp, out)
	}
	err := renameNew(tmp, out)
	if errors.Is(err, unix.EINVAL) || errors.Is(err, unix.ENOSYS) || errors.Is(err, unix.ENOTSUP) {
		if _, seen := os.Lstat(out); seen == nil {
			return ErrExists
		}
		return os.Rename(tmp, out)
	}
	if errors.Is(err, os.ErrExist) {
		return ErrExists
	}
	return err
}

func (c *Client) unmounted(objPath string, work func() error) error {
	was, err := c.release(objPath)
	if err != nil {
		return err
	}
	err = work()
	if was {
		_, back := c.Mount(objPath)
		err = errors.Join(err, back)
	}
	return err
}

func (c *Client) drive(drivePath string) (*Drive, error) {
	snap, err := c.Snapshot()
	if err != nil {
		return nil, err
	}
	d, ok := snap.Drives[drivePath]
	if !ok {
		return nil, ErrNotFound
	}
	if c.onlyEnv == "" {
		return d, nil
	}
	for _, b := range snap.Blocks {
		if b.Drive == drivePath && CheckOnlyEnv(c.onlyEnv, b.Device) == nil {
			return d, nil
		}
	}
	return nil, ErrNotAllowed
}

func (c *Client) item(objPath, kind string) ([]any, error) {
	v, err := c.at(objPath).GetProperty("org.freedesktop.UDisks2.Block.Configuration")
	if err != nil {
		return nil, err
	}
	list, _ := v.Value().([][]any)
	for _, x := range list {
		if len(x) == 2 && x[0] == kind {
			return x, nil
		}
	}
	return nil, nil
}

type confItem struct {
	Kind string
	Data map[string]dbus.Variant
}

func (c *Client) configure(objPath, kind string, data map[string]dbus.Variant) error {
	old, err := c.item(objPath, kind)
	if err != nil {
		return err
	}
	obj := c.at(objPath)
	if old == nil && data == nil {
		return nil
	}
	if old == nil {
		return obj.Call("org.freedesktop.UDisks2.Block.AddConfigurationItem", 0, confItem{kind, data}, emptyOpts()).Err
	}
	prev, ok := old[1].(map[string]dbus.Variant)
	if !ok {
		return ErrInvalid
	}
	if data == nil {
		return obj.Call("org.freedesktop.UDisks2.Block.RemoveConfigurationItem", 0, confItem{kind, prev}, emptyOpts()).Err
	}
	return obj.Call("org.freedesktop.UDisks2.Block.UpdateConfigurationItem", 0, confItem{kind, prev}, confItem{kind, data}, emptyOpts()).Err
}

func raw(s string) dbus.Variant { return dbus.MakeVariant(append([]byte(s), 0)) }

func okMount(dir string) bool {
	if !strings.HasPrefix(dir, "/") || len(dir) > 200 || strings.ContainsAny(dir, "\n\r\x00") || strings.Contains(dir+"/", "/../") || strings.Contains(dir+"/", "/./") || strings.Contains(dir, "//") {
		return false
	}
	if parts := strings.Split(strings.Trim(dir, "/"), "/"); parts[0] == "home" {
		return len(parts) > 2
	}
	for _, p := range []string{"/mnt/", "/media/", "/srv/", "/run/media/"} {
		if rest, ok := strings.CutPrefix(dir, p); ok && strings.Trim(rest, "/") != "" {
			return true
		}
	}
	return false
}

func okOptions(s string) bool {
	return s != "" && len(s) < 500 && !strings.ContainsAny(s, " \t\n\r\x00\"'\\#")
}

func (c *Client) SetFstab(objPath string, enable bool, by, dir, options string) error {
	_, b, err := c.writableBlock(objPath)
	if err != nil {
		return err
	}
	if !enable {
		return c.configure(objPath, "fstab", nil)
	}
	source := sourceOf(b, by)
	if source == "" || !okMount(dir) || !okOptions(options) {
		return ErrInvalid
	}
	return c.configure(objPath, "fstab", map[string]dbus.Variant{"fsname": raw(source), "dir": raw(dir), "type": raw("auto"), "opts": raw(options),
		"freq": dbus.MakeVariant(int32(0)), "passno": dbus.MakeVariant(int32(0))})
}

func (c *Client) SetCrypttab(objPath string, enable bool, passphrase string) error {
	_, b, err := c.writableBlock(objPath)
	if err != nil {
		return err
	}
	if !enable {
		return c.configure(objPath, "crypttab", nil)
	}
	if !b.IsEncrypted || b.IdUUID == "" {
		return ErrInvalid
	}
	name, where := "luks-"+b.IdUUID, ""
	if passphrase != "" {
		where = "/etc/luks-keys/" + name
	}
	return c.configure(objPath, "crypttab", map[string]dbus.Variant{"name": raw(name), "device": raw("UUID=" + b.IdUUID), "passphrase-path": raw(where),
		"passphrase-contents": raw(passphrase), "options": raw("nofail")})
}
