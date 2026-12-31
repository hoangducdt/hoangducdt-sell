package disks

import (
	"bytes"
	"sort"
	"strings"

	"github.com/godbus/dbus/v5"
)

const (
	minFreeGap  uint64 = 1 << 20
	headReserve uint64 = 1 << 20
)

type Guard struct {
	Device string `json:"device"`
	Id     string `json:"id"`
	Size   uint64 `json:"size"`
	UUID   string `json:"uuid"`
}

type SmartAttr struct {
	ID         int    `json:"id"`
	Name       string `json:"name"`
	Value      int    `json:"value"`
	Worst      int    `json:"worst"`
	Threshold  int    `json:"threshold"`
	Pretty     int64  `json:"pretty"`
	PrettyUnit int    `json:"prettyUnit"`
	Failing    bool   `json:"failing"`
}

type SmartInfo struct {
	Supported       bool        `json:"supported"`
	Kind            string      `json:"kind"`
	Failing         bool        `json:"failing"`
	Unread          bool        `json:"unread,omitempty"`
	Off             bool        `json:"off,omitempty"`
	TempC           int         `json:"tempC"`
	PowerOnHours    uint64      `json:"powerOnHours"`
	BadSectors      int64       `json:"badSectors"`
	SelftestStatus  string      `json:"selftestStatus"`
	SelftestPercent int         `json:"selftestPercent"`
	Attributes      []SmartAttr `json:"attributes,omitempty"`
}

type Drive struct {
	Path                string    `json:"path"`
	Id                  string    `json:"id"`
	Vendor              string    `json:"vendor"`
	Model               string    `json:"model"`
	Revision            string    `json:"revision"`
	Serial              string    `json:"serial"`
	Size                uint64    `json:"size"`
	Bus                 string    `json:"bus"`
	RotationRate        int32     `json:"rotationRate"`
	Removable           bool      `json:"removable"`
	Ejectable           bool      `json:"ejectable"`
	CanPowerOff         bool      `json:"canPowerOff"`
	WriteCacheSupported bool      `json:"writeCacheSupported"`
	WriteCacheEnabled   bool      `json:"writeCacheEnabled"`
	PmSupported         bool      `json:"pmSupported"`
	ApmSupported        bool      `json:"apmSupported"`
	AamSupported        bool      `json:"aamSupported"`
	Standby             int32     `json:"standby"`
	Apm                 int32     `json:"apm"`
	Aam                 int32     `json:"aam"`
	EraseMinutes        int32     `json:"eraseMinutes"`
	EraseBetter         int32     `json:"eraseBetter"`
	Smart               SmartInfo `json:"smart"`
	Protected           bool      `json:"protected"`
}

type Block struct {
	Path                string   `json:"path"`
	Device              string   `json:"device"`
	Id                  string   `json:"id"`
	Size                uint64   `json:"size"`
	ReadOnly            bool     `json:"readOnly"`
	Drive               string   `json:"drive"`
	IdUsage             string   `json:"idUsage"`
	IdType              string   `json:"idType"`
	IdLabel             string   `json:"idLabel"`
	IdUUID              string   `json:"idUUID"`
	CryptoBackingDevice string   `json:"cryptoBackingDevice"`
	CleartextDevice     string   `json:"cleartextDevice"`
	HasTable            bool     `json:"hasTable"`
	TableType           string   `json:"tableType"`
	IsPartition         bool     `json:"isPartition"`
	PartNumber          uint32   `json:"partNumber"`
	PartType            string   `json:"partType"`
	PartFlags           uint64   `json:"-"`
	Bootable            bool     `json:"bootable"`
	PartOffset          uint64   `json:"partOffset"`
	PartSize            uint64   `json:"partSize"`
	PartName            string   `json:"partName"`
	PartUUID            string   `json:"partUUID"`
	PartTable           string   `json:"partTable"`
	HasFilesystem       bool     `json:"hasFilesystem"`
	MountPoints         []string `json:"mountPoints"`
	IsEncrypted         bool     `json:"isEncrypted"`
	IsSwap              bool     `json:"isSwap"`
	SwapActive          bool     `json:"swapActive"`
	IsLoop              bool     `json:"isLoop"`
	LoopBackingFile     string   `json:"loopBackingFile"`
	IsContainer         bool     `json:"isContainer"`
	IsContained         bool     `json:"isContained"`
	Fstab               *Fstab   `json:"fstab,omitempty"`
	fstabDirs           []string
	childConf           bool
	HasFstab            bool   `json:"hasFstab"`
	HasCrypttab         bool   `json:"hasCrypttab"`
	Names               []Name `json:"names,omitempty"`
	Protected           bool   `json:"protected"`
	ProtectReason       string `json:"protectReason,omitempty"`
}

type Fstab struct {
	Source  string `json:"source"`
	Dir     string `json:"dir"`
	Options string `json:"options"`
}

type Name struct {
	By     string `json:"by"`
	Source string `json:"source"`
}

type Job struct {
	Path       string   `json:"path"`
	Operation  string   `json:"operation"`
	Progress   float64  `json:"progress"`
	Known      bool     `json:"known"`
	Rate       uint64   `json:"rate,omitempty"`
	Cancelable bool     `json:"cancelable"`
	Objects    []string `json:"objects"`
}

type Segment struct {
	Kind      string  `json:"kind"`
	Offset    uint64  `json:"offset"`
	Size      uint64  `json:"size"`
	Frac      float64 `json:"frac"`
	BlockPath string  `json:"blockPath,omitempty"`
	Within    bool    `json:"within,omitempty"`
}

type DiskView struct {
	Drive    *Drive    `json:"drive,omitempty"`
	Block    *Block    `json:"block"`
	Parts    []*Block  `json:"parts"`
	Segments []Segment `json:"segments"`
}

type Snapshot struct {
	Drives      map[string]*Drive `json:"drives"`
	Blocks      map[string]*Block `json:"blocks"`
	Views       []DiskView        `json:"views"`
	Jobs        []Job             `json:"jobs"`
	Only        string            `json:"only,omitempty"`
	RootUnknown bool              `json:"rootUnknown,omitempty"`
}

func cstr(v dbus.Variant) string {
	b, ok := v.Value().([]byte)
	if !ok {
		return ""
	}
	if i := bytes.IndexByte(b, 0); i >= 0 {
		b = b[:i]
	}
	return string(b)
}

func cstrList(v dbus.Variant) []string {
	arr, ok := v.Value().([][]byte)
	if !ok {
		return nil
	}
	out := make([]string, 0, len(arr))
	for _, b := range arr {
		if i := bytes.IndexByte(b, 0); i >= 0 {
			b = b[:i]
		}
		if len(b) > 0 {
			out = append(out, string(b))
		}
	}
	return out
}

func strVal(m map[string]dbus.Variant, k string) string {
	if v, ok := m[k]; ok {
		if s, ok := v.Value().(string); ok {
			return s
		}
	}
	return ""
}

func boolVal(m map[string]dbus.Variant, k string) bool {
	if v, ok := m[k]; ok {
		if b, ok := v.Value().(bool); ok {
			return b
		}
	}
	return false
}

func u64Val(m map[string]dbus.Variant, k string) uint64 {
	if v, ok := m[k]; ok {
		switch x := v.Value().(type) {
		case uint64:
			return x
		case uint32:
			return uint64(x)
		case uint16:
			return uint64(x)
		case int64:
			if x > 0 {
				return uint64(x)
			}
		case int32:
			if x > 0 {
				return uint64(x)
			}
		}
	}
	return 0
}

func i64Val(m map[string]dbus.Variant, k string) int64 {
	if v, ok := m[k]; ok {
		switch x := v.Value().(type) {
		case int64:
			return x
		case int32:
			return int64(x)
		case uint64:
			return int64(x)
		}
	}
	return 0
}

func f64Val(m map[string]dbus.Variant, k string) float64 {
	if v, ok := m[k]; ok {
		switch x := v.Value().(type) {
		case float64:
			return x
		case uint16:
			return float64(x)
		}
	}
	return 0
}

func objPathVal(m map[string]dbus.Variant, k string) string {
	if v, ok := m[k]; ok {
		if p, ok := v.Value().(dbus.ObjectPath); ok {
			s := string(p)
			if s != "/" {
				return s
			}
		}
	}
	return ""
}

func hasConfigKind(v dbus.Variant, want string) bool {
	arr, ok := v.Value().([][]any)
	if ok {
		for _, item := range arr {
			if len(item) >= 1 {
				if s, ok := item[0].(string); ok && s == want {
					return true
				}
			}
		}
	}
	return false
}

func fstabLines(v dbus.Variant) []Fstab {
	list, _ := v.Value().([][]any)
	var out []Fstab
	for _, item := range list {
		if len(item) != 2 || item[0] != "fstab" {
			continue
		}
		if m, ok := item[1].(map[string]dbus.Variant); ok {
			out = append(out, Fstab{Source: cstr(m["fsname"]), Dir: cstr(m["dir"]), Options: cstr(m["opts"])})
		}
	}
	return out
}

func fstabOf(v dbus.Variant) *Fstab {
	if lines := fstabLines(v); len(lines) > 0 {
		return &lines[0]
	}
	return nil
}

func fstabDirs(v dbus.Variant) []string {
	var out []string
	for _, l := range fstabLines(v) {
		out = append(out, l.Dir)
	}
	return out
}

func ParseManagedObjects(objs map[dbus.ObjectPath]map[string]map[string]dbus.Variant) *Snapshot {
	snap := &Snapshot{
		Drives: make(map[string]*Drive),
		Blocks: make(map[string]*Block),
	}
	for op, ifaces := range objs {
		p := string(op)
		if jm, ok := ifaces["org.freedesktop.UDisks2.Job"]; ok {
			j := Job{Path: p, Operation: strVal(jm, "Operation"), Progress: f64Val(jm, "Progress"), Known: boolVal(jm, "ProgressValid"), Rate: u64Val(jm, "Rate"), Cancelable: boolVal(jm, "Cancelable")}
			list, _ := jm["Objects"].Value().([]dbus.ObjectPath)
			for _, o := range list {
				j.Objects = append(j.Objects, string(o))
			}
			if j.Operation != "cleanup" {
				snap.Jobs = append(snap.Jobs, j)
			}
		}
		if dm, ok := ifaces["org.freedesktop.UDisks2.Drive"]; ok {
			d := &Drive{
				Path:         p,
				Id:           strVal(dm, "Id"),
				Vendor:       strings.TrimSpace(strVal(dm, "Vendor")),
				Model:        strings.TrimSpace(strVal(dm, "Model")),
				Revision:     strings.TrimSpace(strVal(dm, "Revision")),
				Serial:       strings.TrimSpace(strVal(dm, "Serial")),
				Size:         u64Val(dm, "Size"),
				Bus:          strVal(dm, "ConnectionBus"),
				RotationRate: int32(i64Val(dm, "RotationRate")),
				Removable:    boolVal(dm, "Removable"),
				Ejectable:    boolVal(dm, "Ejectable"),
				CanPowerOff:  boolVal(dm, "CanPowerOff"),
				Standby:      -1,
				Apm:          -1,
				Aam:          -1,
			}
			if conf, ok := dm["Configuration"].Value().(map[string]dbus.Variant); ok {
				for k, to := range map[string]*int32{"ata-pm-standby": &d.Standby, "ata-apm-level": &d.Apm, "ata-aam-level": &d.Aam} {
					if n, ok := conf[k].Value().(int32); ok {
						*to = n
					}
				}
			}
			if ata, ok := ifaces["org.freedesktop.UDisks2.Drive.Ata"]; ok {
				d.WriteCacheSupported = boolVal(ata, "WriteCacheSupported")
				d.WriteCacheEnabled = boolVal(ata, "WriteCacheEnabled")
				d.PmSupported = boolVal(ata, "PmSupported")
				d.ApmSupported = boolVal(ata, "ApmSupported")
				d.AamSupported = boolVal(ata, "AamSupported")
				if !boolVal(ata, "SecurityFrozen") {
					d.EraseMinutes = int32(i64Val(ata, "SecurityEraseUnitMinutes"))
					d.EraseBetter = int32(i64Val(ata, "SecurityEnhancedEraseUnitMinutes"))
				}
				if boolVal(ata, "SmartSupported") {
					k := f64Val(ata, "SmartTemperature")
					tempC := 0
					if k > 100 {
						tempC = int(k - 273.15 + 0.5)
					}
					d.Smart = SmartInfo{
						Supported:       true,
						Kind:            "ata",
						Failing:         boolVal(ata, "SmartFailing"),
						Unread:          !boolVal(ata, "SmartEnabled") || u64Val(ata, "SmartUpdated") == 0,
						Off:             !boolVal(ata, "SmartEnabled"),
						TempC:           tempC,
						PowerOnHours:    u64Val(ata, "SmartPowerOnSeconds") / 3600,
						BadSectors:      i64Val(ata, "SmartNumBadSectors"),
						SelftestStatus:  strVal(ata, "SmartSelftestStatus"),
						SelftestPercent: int(i64Val(ata, "SmartSelftestPercentRemaining")),
					}
				}
			}
			if nvme, ok := ifaces["org.freedesktop.UDisks2.NVMe.Controller"]; ok {
				k := f64Val(nvme, "SmartTemperature")
				tempC := 0
				if k > 100 {
					tempC = int(k - 273.15 + 0.5)
				}
				crit := false
				if cv, ok := nvme["SmartCriticalWarning"]; ok {
					if arr, ok := cv.Value().([]string); ok && len(arr) > 0 {
						crit = true
					}
				}
				d.Smart = SmartInfo{
					Supported:       true,
					Kind:            "nvme",
					Failing:         crit,
					Unread:          u64Val(nvme, "SmartUpdated") == 0,
					TempC:           tempC,
					PowerOnHours:    u64Val(nvme, "SmartPowerOnHours"),
					SelftestStatus:  strVal(nvme, "SmartSelftestStatus"),
					SelftestPercent: int(i64Val(nvme, "SmartSelftestPercentRemaining")),
				}
			}
			snap.Drives[p] = d
		}
		_, isPart := ifaces["org.freedesktop.UDisks2.Partition"]
		if bm, ok := ifaces["org.freedesktop.UDisks2.Block"]; ok && (isPart || !boolVal(bm, "HintIgnore")) {
			b := &Block{
				Path:                p,
				Device:              cstr(bm["Device"]),
				Id:                  strVal(bm, "Id"),
				Size:                u64Val(bm, "Size"),
				ReadOnly:            boolVal(bm, "ReadOnly"),
				Drive:               objPathVal(bm, "Drive"),
				IdUsage:             strVal(bm, "IdUsage"),
				IdType:              strVal(bm, "IdType"),
				IdLabel:             strVal(bm, "IdLabel"),
				IdUUID:              strVal(bm, "IdUUID"),
				CryptoBackingDevice: objPathVal(bm, "CryptoBackingDevice"),
				HasFstab:            hasConfigKind(bm["Configuration"], "fstab"),
				HasCrypttab:         hasConfigKind(bm["Configuration"], "crypttab"),
			}
			b.Fstab, b.fstabDirs = fstabOf(bm["Configuration"]), fstabDirs(bm["Configuration"])
			if pt, ok := ifaces["org.freedesktop.UDisks2.PartitionTable"]; ok {
				b.HasTable = true
				b.TableType = strVal(pt, "Type")
			}
			if part, ok := ifaces["org.freedesktop.UDisks2.Partition"]; ok {
				b.IsPartition = true
				b.PartNumber = uint32(u64Val(part, "Number"))
				b.PartType = strVal(part, "Type")
				b.PartFlags = u64Val(part, "Flags")
				b.PartOffset = u64Val(part, "Offset")
				b.PartSize = u64Val(part, "Size")
				b.PartName = strVal(part, "Name")
				b.PartUUID = strVal(part, "UUID")
				b.PartTable = objPathVal(part, "Table")
				b.IsContainer = boolVal(part, "IsContainer")
				b.IsContained = boolVal(part, "IsContained")
			}
			if fs, ok := ifaces["org.freedesktop.UDisks2.Filesystem"]; ok {
				b.HasFilesystem = true
				b.MountPoints = cstrList(fs["MountPoints"])
			}
			if enc, ok := ifaces["org.freedesktop.UDisks2.Encrypted"]; ok {
				b.IsEncrypted = true
				b.CleartextDevice = objPathVal(enc, "CleartextDevice")
				b.childConf = hasConfigKind(enc["ChildConfiguration"], "fstab") || hasConfigKind(enc["ChildConfiguration"], "crypttab")
			}
			if sw, ok := ifaces["org.freedesktop.UDisks2.Swapspace"]; ok {
				b.IsSwap = true
				b.SwapActive = boolVal(sw, "Active")
			}
			if lp, ok := ifaces["org.freedesktop.UDisks2.Loop"]; ok {
				b.IsLoop = true
				b.LoopBackingFile = cstr(lp["BackingFile"])
			}
			b.Names = namesOf(b, cstrList(bm["Symlinks"]))
			snap.Blocks[p] = b
		}
	}
	dropShared(snap.Blocks)
	sort.Slice(snap.Jobs, func(i, j int) bool { return snap.Jobs[i].Path < snap.Jobs[j].Path })
	BuildViews(snap)
	return snap
}

func BuildSegments(diskSize uint64, parts []*Block) []Segment {
	if diskSize < minFreeGap {
		return nil
	}
	var top, deep []*Block
	for _, p := range parts {
		if p.IsContained {
			deep = append(deep, p)
		} else {
			top = append(top, p)
		}
	}
	end := diskSize
	if end > headReserve {
		end -= headReserve
	}
	return fill(headReserve, end, diskSize, top, deep, false)
}

func fill(from, to, disk uint64, parts, deep []*Block, within bool) []Segment {
	var out []Segment
	parts = append([]*Block(nil), parts...)
	sort.Slice(parts, func(i, j int) bool { return parts[i].PartOffset < parts[j].PartOffset })
	gap := func(a, b uint64) {
		if b > a && b-a >= minFreeGap {
			out = append(out, Segment{Kind: "free", Offset: a, Size: b - a, Frac: float64(b-a) / float64(disk), Within: within})
		}
	}
	for _, p := range parts {
		size := p.PartSize
		if size == 0 {
			size = p.Size
		}
		gap(from, p.PartOffset)
		s := Segment{Kind: "part", Offset: p.PartOffset, Size: size, Frac: float64(size) / float64(disk), BlockPath: p.Path, Within: within}
		if p.IsContainer {
			s.Kind, s.Frac = "extended", 0
		}
		out = append(out, s)
		if p.IsContainer {
			out = append(out, fill(p.PartOffset+headReserve, p.PartOffset+size, disk, deep, nil, true)...)
		}
		from = max(from, p.PartOffset+size)
	}
	gap(from, to)
	return out
}

func BuildViews(snap *Snapshot) {
	partsByTable := make(map[string][]*Block)
	var roots []*Block
	for _, b := range snap.Blocks {
		if b.IsPartition && b.PartTable != "" {
			partsByTable[b.PartTable] = append(partsByTable[b.PartTable], b)
			continue
		}
		if b.CryptoBackingDevice != "" {
			continue
		}
		if b.Size == 0 && (b.Drive == "" || b.IsLoop) {
			continue
		}
		roots = append(roots, b)
	}
	sort.Slice(roots, func(i, j int) bool { return roots[i].Device < roots[j].Device })
	views := make([]DiskView, 0, len(roots))
	for _, r := range roots {
		ps := partsByTable[r.Path]
		sort.Slice(ps, func(i, j int) bool { return ps[i].PartOffset < ps[j].PartOffset })
		var segs []Segment
		if r.HasTable || len(ps) > 0 {
			segs = BuildSegments(r.Size, ps)
		} else if r.Size > 0 {
			segs = []Segment{{Kind: "part", Size: r.Size, Frac: 1, BlockPath: r.Path}}
		}
		views = append(views, DiskView{
			Drive:    snap.Drives[r.Drive],
			Block:    r,
			Parts:    ps,
			Segments: segs,
		})
	}
	snap.Views = views
}
