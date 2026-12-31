package disks

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
)

var (
	ErrProtected   = errors.New("protected system or active swap device")
	ErrNotAllowed  = errors.New("device blocked by SELL_DISKS_ONLY")
	ErrMismatch    = errors.New("device identity changed before write")
	ErrNotFound    = errors.New("object not found")
	ErrInvalid     = errors.New("invalid request")
	ErrUnsupported = errors.New("not supported by this file system")
	ErrDamaged     = errors.New("the file system has errors that could not be repaired")
	ErrUnchecked   = errors.New("resized, but the file system still has errors afterwards")
	ErrNoTool      = errors.New("the tool of this file system is not installed")
)

var protectedTrees = []string{"/boot", "/efi", "/nix", "/opt", "/root", "/usr", "/var"}

func CheckOnlyEnv(onlyEnv, devPath string) error {
	only := strings.TrimSpace(onlyEnv)
	if only == "" {
		return nil
	}
	if !strings.HasPrefix(only, "/dev/") || !strings.HasPrefix(devPath, "/dev/") {
		return ErrNotAllowed
	}
	if devPath == only {
		return nil
	}
	rest, ok := strings.CutPrefix(devPath, only)
	if !ok || rest == "" {
		return ErrNotAllowed
	}
	last := only[len(only)-1]
	if last >= '0' && last <= '9' {
		if strings.HasPrefix(rest, "p") && len(rest) > 1 && isDigits(rest[1:]) {
			return nil
		}
		return ErrNotAllowed
	}
	if isDigits(rest) {
		return nil
	}
	return ErrNotAllowed
}

func isDigits(s string) bool {
	if s == "" {
		return false
	}
	for i := 0; i < len(s); i++ {
		if s[i] < '0' || s[i] > '9' {
			return false
		}
	}
	return true
}

func isProtectedMount(mp string) bool {
	if mp == "/" || mp == "/home" {
		return true
	}
	for _, tree := range protectedTrees {
		if mp == tree || strings.HasPrefix(mp, tree+"/") {
			return true
		}
	}
	return false
}

type systemMounts struct {
	byDev map[string]string
	pools map[string]string
}

func parseProcMounts(text string) systemMounts {
	out := systemMounts{byDev: map[string]string{}, pools: map[string]string{}}
	for _, line := range strings.Split(text, "\n") {
		f := strings.Fields(line)
		if len(f) < 2 || !isProtectedMount(f[1]) {
			continue
		}
		source, mp := f[0], f[1]
		if len(f) > 2 && f[2] == "zfs" {
			pool, _, _ := strings.Cut(source, "/")
			if _, ok := out.pools[pool]; !ok || mp == "/" {
				out.pools[pool] = mp
			}
			continue
		}
		for _, dev := range strings.Split(source, ":") {
			if _, ok := out.byDev[dev]; !ok || mp == "/" {
				out.byDev[dev] = mp
			}
		}
	}
	return out
}

func parseProcSwaps(text string) map[string]bool {
	out := make(map[string]bool)
	lines := strings.Split(text, "\n")
	for i := 1; i < len(lines); i++ {
		f := strings.Fields(lines[i])
		if len(f) >= 1 && strings.HasPrefix(f[0], "/dev/") {
			out[f[0]] = true
		}
	}
	return out
}

func ReadSysSlaves() map[string][]string {
	out := make(map[string][]string)
	entries, err := os.ReadDir("/sys/block")
	if err != nil {
		return out
	}
	for _, e := range entries {
		name := e.Name()
		slavesDir := filepath.Join("/sys/block", name, "slaves")
		slaves, err := os.ReadDir(slavesDir)
		if err != nil || len(slaves) == 0 {
			continue
		}
		list := make([]string, 0, len(slaves))
		for _, s := range slaves {
			list = append(list, "/dev/"+s.Name())
		}
		out["/dev/"+name] = list
	}
	return out
}

func markBootable(snap *Snapshot) {
	for _, b := range snap.Blocks {
		b.Bootable = b.IsPartition && isBootable(tableOf(snap, b), b.PartFlags)
	}
}

func MarkProtected(snap *Snapshot, mountsText, swapsText string, slaves map[string][]string) {
	if snap == nil {
		return
	}
	byDev := make(map[string]*Block, len(snap.Blocks))
	for _, b := range snap.Blocks {
		if b.Device != "" {
			byDev[b.Device] = b
		}
	}
	sys := parseProcMounts(mountsText)
	pm := sys.byDev
	ps := parseProcSwaps(swapsText)
	rootFound := false

	mark := func(b *Block, reason string) bool {
		if b == nil || b.Protected {
			return false
		}
		b.Protected = true
		b.ProtectReason = reason
		return true
	}
	inUse := func(b *Block, mp string) {
		rootFound = rootFound || mp == "/"
		mark(b, mp)
	}

	for _, b := range snap.Blocks {
		for _, mp := range b.MountPoints {
			if isProtectedMount(mp) {
				inUse(b, mp)
			}
		}
		if mp, ok := pm[b.Device]; ok {
			inUse(b, mp)
		}
		if mp, ok := sys.pools[b.IdLabel]; ok && b.IdType == "zfs_member" && b.IdLabel != "" {
			inUse(b, mp)
		}
		for _, dir := range b.fstabDirs {
			if isProtectedMount(dir) {
				mark(b, dir)
			}
		}
		if b.SwapActive || ps[b.Device] {
			mark(b, "swap")
		}
	}

	for dev, mp := range pm {
		if b, ok := byDev[dev]; ok {
			inUse(b, mp)
		}
		for _, sl := range slaves[dev] {
			if sb, ok := byDev[sl]; ok {
				inUse(sb, mp)
			}
		}
	}
	for dev := range ps {
		for _, sl := range slaves[dev] {
			if sb, ok := byDev[sl]; ok {
				mark(sb, "swap")
			}
		}
	}

	changed := true
	for changed {
		changed = false
		protectedDrives := make(map[string]string)
		protectedBtrfs := make(map[string]string)
		for _, b := range snap.Blocks {
			if !b.Protected {
				continue
			}
			if b.CryptoBackingDevice != "" {
				if mark(snap.Blocks[b.CryptoBackingDevice], b.ProtectReason) {
					changed = true
				}
			}
			if b.PartTable != "" {
				if mark(snap.Blocks[b.PartTable], b.ProtectReason) {
					changed = true
				}
			}
			if b.Drive != "" {
				protectedDrives[b.Drive] = b.ProtectReason
			}
			if b.IdType == "btrfs" && b.IdUUID != "" {
				protectedBtrfs[b.IdUUID] = b.ProtectReason
			}
			for _, sl := range slaves[b.Device] {
				if mark(byDev[sl], b.ProtectReason) {
					changed = true
				}
			}
		}
		for _, b := range snap.Blocks {
			if b.Protected {
				continue
			}
			if r, ok := protectedDrives[b.Drive]; ok && b.Drive != "" {
				if mark(b, r) {
					changed = true
				}
			}
			if r, ok := protectedBtrfs[b.IdUUID]; ok && b.IdType == "btrfs" && b.IdUUID != "" {
				if mark(b, r) {
					changed = true
				}
			}
		}
	}

	snap.RootUnknown = !rootFound
	for _, b := range snap.Blocks {
		if b.Protected && b.Drive != "" {
			if d, ok := snap.Drives[b.Drive]; ok {
				d.Protected = true
			}
		}
	}
}

func VerifyWritable(snap *Snapshot, objPath, onlyEnv string) (*Block, error) {
	b, ok := snap.Blocks[objPath]
	if !ok {
		return nil, ErrNotFound
	}
	if err := CheckOnlyEnv(onlyEnv, backing(snap, b).Device); err != nil {
		return nil, err
	}
	if b.Protected {
		return nil, ErrProtected
	}
	if snap.RootUnknown && !strings.HasPrefix(backing(snap, b).Device, "/dev/loop") {
		return nil, ErrNoRoot
	}
	if b.Drive != "" {
		if d, ok := snap.Drives[b.Drive]; ok && d.Protected {
			return nil, ErrProtected
		}
	}
	return b, nil
}

func VerifyGuard(b *Block, g Guard) error {
	if b == nil || g.Device == "" {
		return ErrMismatch
	}
	if b.Device != g.Device || b.Size != g.Size || b.Id != g.Id || b.IdUUID != g.UUID {
		return ErrMismatch
	}
	return nil
}

var toolPackages = map[string]string{
	"mkfs.ext4":  "e2fsprogs",
	"mke2fs":     "e2fsprogs",
	"e2fsck":     "e2fsprogs",
	"resize2fs":  "e2fsprogs",
	"mkfs.btrfs": "btrfs-progs",
	"btrfs":      "btrfs-progs",
	"mkfs.xfs":   "xfsprogs",
	"xfs_repair": "xfsprogs",
	"mkfs.vfat":  "dosfstools",
	"mkfs.fat":   "dosfstools",
	"fsck.fat":   "dosfstools",
	"mkfs.exfat": "exfatprogs",
	"fsck.exfat": "exfatprogs",
	"mkfs.ntfs":  "ntfsprogs",
	"mkntfs":     "ntfsprogs",
	"ntfsfix":    "ntfsprogs",
	"ntfsresize": "ntfsprogs",
	"mkfs.f2fs":  "f2fs-tools",
	"fsck.f2fs":  "f2fs-tools",
	"mkswap":     "util-linux",
	"cryptsetup": "cryptsetup",
}

func MissingPackage(tool string) string {
	base := filepath.Base(strings.TrimSpace(tool))
	if pkg, ok := toolPackages[base]; ok {
		return pkg
	}
	return base
}
