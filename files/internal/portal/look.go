package portal

import (
	"bufio"
	"context"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
	"syscall"

	"github.com/godbus/dbus/v5"
)

const (
	usbInterface = "org.freedesktop.impl.portal.Usb"
	setInterface = "org.freedesktop.impl.portal.Settings"
	appearance   = "org.freedesktop.appearance"
	desktopLook  = "org.gnome.desktop.interface"
	kindUsb      = uint32(4)
)

type usbDevice struct {
	ID   string
	Info map[string]dbus.Variant
	Want map[string]dbus.Variant
}

type usbGrant struct {
	ID   string
	Want map[string]dbus.Variant
}

func usbSource(d usbDevice) Source {
	props, _ := option[map[string]dbus.Variant](d.Info, "properties")
	first := func(keys ...string) string {
		for _, k := range keys {
			if v, _ := option[string](props, k); v != "" {
				return strings.ReplaceAll(v, "_", " ")
			}
		}
		return ""
	}
	title := strings.TrimSpace(first("ID_VENDOR_FROM_DATABASE", "ID_VENDOR") + " " + first("ID_MODEL_FROM_DATABASE", "ID_MODEL"))
	node, _ := option[string](d.Info, "device-file")
	if title == "" {
		title = first("ID_VENDOR_ID") + ":" + first("ID_MODEL_ID")
	}
	return Source{Key: d.ID, Kind: kindUsb, App: node, Title: title}
}

func (d usbs) AcquireDevices(sender dbus.Sender, handle dbus.ObjectPath, parent, app string, devices []usbDevice, opts map[string]dbus.Variant) (uint32, map[string]dbus.Variant, *dbus.Error) {
	if err := d.svc.stranger(sender); err != nil {
		return 2, none(), err
	}
	ctx, done := d.svc.open(handle)
	defer done()
	ask := ShareAsk{Mode: "usb", App: app}
	for _, x := range devices {
		ask.Sources = append(ask.Sources, usbSource(x))
	}
	if len(ask.Sources) == 0 {
		return 2, none(), nil
	}
	ans, ok, err := d.share.Share(ctx, ask)
	if err != nil {
		return 2, none(), nil
	}
	grants := []usbGrant{}
	for _, s := range chosen(ask.Sources, ans.Keys, true) {
		for _, x := range devices {
			if x.ID == s.Key {
				write, _ := option[bool](x.Want, "writable")
				grants = append(grants, usbGrant{x.ID, map[string]dbus.Variant{"writable": dbus.MakeVariant(write)}})
				break
			}
		}
	}
	if !ok || len(grants) == 0 {
		return 1, none(), nil
	}
	return 0, map[string]dbus.Variant{"devices": dbus.MakeVariant(grants)}, nil
}

var accents = map[string]rgb{
	"blue": hex(0x3584e4), "teal": hex(0x2190a4), "green": hex(0x3a944a), "yellow": hex(0xc88800), "orange": hex(0xed5b00),
	"red": hex(0xe62d42), "pink": hex(0xd56199), "purple": hex(0x9141ac), "slate": hex(0x6f8396),
}

func hex(v uint32) rgb {
	return rgb{float64(v>>16&255) / 255, float64(v>>8&255) / 255, float64(v&255) / 255}
}

func gsetting(key string) string {
	out, err := exec.Command("gsettings", "get", desktopLook, key).Output()
	if err != nil {
		return ""
	}
	return strings.Trim(strings.TrimSpace(string(out)), "'")
}

func lookOf(key, value string) (string, dbus.Variant, bool) {
	switch key {
	case "accent-color":
		c, ok := accents[value]
		return "accent-color", dbus.MakeVariant(c), ok
	case "enable-animations":
		on, err := strconv.ParseBool(value)
		still := uint32(0)
		if !on {
			still = 1
		}
		return "reduced-motion", dbus.MakeVariant(still), err == nil
	}
	return "", dbus.Variant{}, false
}

func (d *Desk) follow() {
	d.watch.Do(func() {
		d.svc.enter()
		go func() {
			runtime.LockOSThread()
			defer runtime.UnlockOSThread()
			defer d.svc.leave()
			ctx, stop := context.WithCancel(d.svc.conn.Context())
			defer stop()
			cmd := exec.CommandContext(ctx, "gsettings", "monitor", desktopLook)
			cmd.SysProcAttr = &syscall.SysProcAttr{Pdeathsig: syscall.SIGTERM}
			pipe, err := cmd.StdoutPipe()
			if err != nil || cmd.Start() != nil {
				return
			}
			for lines := bufio.NewScanner(pipe); lines.Scan(); {
				key, value, _ := strings.Cut(lines.Text(), ": ")
				if name, v, ok := lookOf(key, strings.Trim(value, "'")); ok {
					_ = d.svc.conn.Emit(ObjectPath, setInterface+".SettingChanged", appearance, name, v)
				}
			}
			_ = cmd.Wait()
		}()
	})
}

func (d *Desk) looks() map[string]dbus.Variant {
	out := none()
	for _, key := range []string{"accent-color", "enable-animations"} {
		if name, v, ok := lookOf(key, gsetting(key)); ok {
			out[name] = v
		}
	}
	return out
}

func wanted(namespaces []string) bool {
	if len(namespaces) == 0 {
		return true
	}
	for _, n := range namespaces {
		if base, glob := strings.CutSuffix(n, "*"); n == "" || n == appearance || glob && strings.HasPrefix(appearance, base) {
			return true
		}
	}
	return false
}

func (d looks) ReadAll(namespaces []string) (map[string]map[string]dbus.Variant, *dbus.Error) {
	d.svc.enter()
	defer d.svc.leave()
	d.follow()
	out := map[string]map[string]dbus.Variant{}
	if wanted(namespaces) {
		out[appearance] = d.Desk.looks()
	}
	return out, nil
}

func (d looks) Read(namespace, key string) (dbus.Variant, *dbus.Error) {
	d.svc.enter()
	defer d.svc.leave()
	d.follow()
	if v, ok := d.Desk.looks()[key]; ok && namespace == appearance {
		return v, nil
	}
	return dbus.Variant{}, dbus.NewError("org.freedesktop.portal.Error.NotFound", []any{"Requested setting not found"})
}
