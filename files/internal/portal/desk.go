package portal

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/godbus/dbus/v5"
	"github.com/godbus/dbus/v5/prop"
)

const (
	shotInterface  = "org.freedesktop.impl.portal.Screenshot"
	paperInterface = "org.freedesktop.impl.portal.Wallpaper"
	backInterface  = "org.freedesktop.impl.portal.Background"
	gnomeShot      = "org.gnome.Shell.Screenshot"
	mostImage      = 100 << 20
)

type rgb struct{ R, G, B float64 }

type Desk struct {
	svc   *Service
	cast  *Cast
	share Sharer
	home  string
	watch sync.Once
	run   func(ctx context.Context, argv ...string) error
}

func deskProps() prop.Map {
	at := func(v uint32) map[string]*prop.Prop {
		return map[string]*prop.Prop{"version": {Value: v, Emit: prop.EmitFalse}}
	}
	return prop.Map{shotInterface: at(2), paperInterface: at(1), backInterface: at(2), usbInterface: at(1), setInterface: at(1)}
}

type shots struct{ *Desk }
type papers struct{ *Desk }
type backs struct{ *Desk }
type usbs struct{ *Desk }
type looks struct{ *Desk }

func (d *Desk) parts() map[string]any {
	return map[string]any{shotInterface: shots{d}, paperInterface: papers{d}, backInterface: backs{d}, usbInterface: usbs{d}, setInterface: looks{d}}
}

func (d *Desk) export() error {
	for name, v := range d.parts() {
		if err := d.svc.conn.Export(v, ObjectPath, name); err != nil {
			return err
		}
	}
	return nil
}

func Run(ctx context.Context, argv ...string) error {
	return exec.CommandContext(ctx, argv[0], argv[1:]...).Run()
}

func (d *Desk) pictures(ctx context.Context) string {
	out, err := exec.CommandContext(ctx, "xdg-user-dir", "PICTURES").Output()
	dir := strings.TrimSpace(string(out))
	if err != nil || !filepath.IsAbs(dir) || filepath.Clean(dir) == filepath.Clean(d.home) {
		dir = filepath.Join(d.home, "Pictures")
	}
	return filepath.Join(dir, "Screenshots")
}

func (d shots) Screenshot(sender dbus.Sender, handle dbus.ObjectPath, app, parent string, opts map[string]dbus.Variant) (uint32, map[string]dbus.Variant, *dbus.Error) {
	if err := d.svc.stranger(sender); err != nil {
		return 2, none(), err
	}
	ctx, done := d.svc.open(handle)
	defer done()
	argv := []string{"grim"}
	if ask, _ := option[bool](opts, "interactive"); ask {
		list, err := d.share.Monitors(ctx)
		if err != nil {
			return 2, none(), nil
		}
		_, missing := exec.LookPath("slurp")
		ans, ok, err := d.share.Share(ctx, ShareAsk{Mode: "shot", App: app, Sources: list, Area: missing == nil})
		if err != nil {
			return 2, none(), nil
		}
		if !ok || len(ans.Keys) != 1 {
			return 1, none(), nil
		}
		switch key := ans.Keys[0]; {
		case key == "area":
			out, err := exec.CommandContext(ctx, "slurp").Output()
			if err != nil {
				return 1, none(), nil
			}
			argv = append(argv, "-g", strings.TrimSpace(string(out)))
		case key != "all":
			one := chosen(list, ans.Keys, false)
			if len(one) != 1 {
				return 2, none(), nil
			}
			argv = append(argv, "-o", one[0].Key[1:])
		}
		select {
		case <-time.After(300 * time.Millisecond):
		case <-ctx.Done():
			return 1, none(), nil
		}
	}
	dir := d.pictures(ctx)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return 2, none(), nil
	}
	at := filepath.Join(dir, "Screenshot "+time.Now().Format("2006-01-02 15-04-05.000")+".png")
	if err := d.run(ctx, append(argv, at)...); err != nil {
		os.Remove(at)
		return 2, none(), nil
	}
	return 0, map[string]dbus.Variant{"uri": dbus.MakeVariant((&url.URL{Scheme: "file", Path: at}).String())}, nil
}

func (d shots) PickColor(sender dbus.Sender, handle dbus.ObjectPath, app, parent string, opts map[string]dbus.Variant) (uint32, map[string]dbus.Variant, *dbus.Error) {
	if err := d.svc.stranger(sender); err != nil {
		return 2, none(), err
	}
	ctx, done := d.svc.open(handle)
	defer done()
	var res map[string]dbus.Variant
	if err := d.svc.conn.Object(gnomeShot, "/org/gnome/Shell/Screenshot").CallWithContext(ctx, gnomeShot+".PickColor", 0).Store(&res); err != nil {
		return 1, none(), nil
	}
	var c rgb
	if v, ok := res["color"]; !ok || dbus.Store([]any{v.Value()}, &c) != nil {
		return 1, none(), nil
	}
	return 0, map[string]dbus.Variant{"color": dbus.MakeVariant(c)}, nil
}

func (d *Desk) keepImage(uri string) (string, error) {
	u, err := url.Parse(uri)
	if err != nil || u.Scheme != "file" || !filepath.IsAbs(u.Path) {
		return "", os.ErrInvalid
	}
	st, err := os.Stat(u.Path)
	if err != nil || !st.Mode().IsRegular() || st.Size() > mostImage {
		return "", os.ErrInvalid
	}
	in, err := os.Open(u.Path)
	if err != nil {
		return "", err
	}
	defer in.Close()
	head := make([]byte, 512)
	n, _ := io.ReadFull(in, head)
	ext := map[string]string{"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif", "image/bmp": ".bmp"}[http.DetectContentType(head[:n])]
	if ext == "" {
		return "", os.ErrInvalid
	}
	if _, err := in.Seek(0, io.SeekStart); err != nil {
		return "", err
	}
	dir := filepath.Join(filepath.Dir(d.pictures(context.Background())), "Wallpapers")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	out, err := os.CreateTemp(dir, "app-*"+ext)
	if err != nil {
		return "", err
	}
	_, err = io.Copy(out, io.LimitReader(in, mostImage))
	if e := out.Close(); err == nil {
		err = e
	}
	if err != nil {
		os.Remove(out.Name())
		return "", err
	}
	return out.Name(), nil
}

func (d papers) SetWallpaperURI(sender dbus.Sender, handle dbus.ObjectPath, app, parent, uri string, opts map[string]dbus.Variant) (uint32, *dbus.Error) {
	if err := d.svc.stranger(sender); err != nil {
		return 2, err
	}
	ctx, done := d.svc.open(handle)
	defer done()
	at, err := d.keepImage(uri)
	if err != nil {
		return 2, nil
	}
	if _, ok, err := d.share.Share(ctx, ShareAsk{Mode: "wallpaper", App: app, Image: at}); err != nil || !ok {
		os.Remove(at)
		if err != nil && ctx.Err() == nil {
			return 2, nil
		}
		return 1, nil
	}
	if err := d.run(ctx, "qs", "-c", "hoangducdt", "ipc", "call", "wallpaper", "set", at); err != nil {
		os.Remove(at)
		return 2, nil
	}
	return 0, nil
}

func (d backs) GetAppState(sender dbus.Sender) (map[string]dbus.Variant, *dbus.Error) {
	if err := d.svc.stranger(sender); err != nil {
		return nil, err
	}
	d.svc.enter()
	defer d.svc.leave()
	ctx, stop := context.WithTimeout(context.Background(), 5*time.Second)
	defer stop()
	list, err := d.cast.windows(ctx)
	if err != nil {
		return nil, dbus.MakeFailedError(err)
	}
	out := none()
	for _, w := range list {
		if w.App != "" {
			out[w.App] = dbus.MakeVariant(uint32(2))
		}
	}
	return out, nil
}

func (d backs) NotifyBackground(sender dbus.Sender, handle dbus.ObjectPath, app, name string) (uint32, map[string]dbus.Variant, *dbus.Error) {
	if err := d.svc.stranger(sender); err != nil {
		return 2, none(), err
	}
	return 0, map[string]dbus.Variant{"result": dbus.MakeVariant(uint32(2))}, nil
}

var appID = regexp.MustCompile(`^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$`)

func quoteExec(argv []string) (string, bool) {
	out := make([]string, 0, len(argv))
	for _, a := range argv {
		for _, r := range a {
			if r < 0x20 || r == 0x7f {
				return "", false
			}
		}
		a = strings.NewReplacer(`\`, `\\\\`, `"`, `\\"`, "`", "\\\\`", `$`, `\\$`, `%`, `%%`).Replace(a)
		out = append(out, `"`+a+`"`)
	}
	return strings.Join(out, " "), len(out) > 0
}

func replace(at, text string) error {
	if err := os.MkdirAll(filepath.Dir(at), 0o755); err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(at), ".sell-*")
	if err != nil {
		return err
	}
	_, err = f.WriteString(text)
	if err = errors.Join(err, f.Chmod(0o644), f.Close()); err == nil {
		err = os.Rename(f.Name(), at)
	}
	if err != nil {
		os.Remove(f.Name())
	}
	return err
}

func (d backs) EnableAutostart(sender dbus.Sender, app string, enable bool, argv []string, flags uint32) (bool, *dbus.Error) {
	if err := d.svc.stranger(sender); err != nil {
		return false, err
	}
	if !appID.MatchString(app) {
		return false, nil
	}
	conf := os.Getenv("XDG_CONFIG_HOME")
	if !filepath.IsAbs(conf) {
		conf = filepath.Join(d.home, ".config")
	}
	at := filepath.Join(conf, "autostart", app+".desktop")
	const mark = "X-Sell-Portal=true"
	if old, err := os.ReadFile(at); err != nil && !errors.Is(err, os.ErrNotExist) || err == nil && !strings.Contains(string(old), mark) {
		return false, nil
	}
	if !enable {
		os.Remove(at)
		return false, nil
	}
	line, ok := quoteExec(argv)
	if !ok {
		return false, nil
	}
	text := "[Desktop Entry]\nType=Application\nName=" + app + "\nExec=" + line + "\nX-Flatpak=" + app + "\n" + mark + "\n"
	if flags&1 != 0 {
		text += "DBusActivatable=true\n"
	}
	return replace(at, text) == nil, nil
}
