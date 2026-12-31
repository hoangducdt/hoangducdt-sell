package tray

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"time"

	"github.com/godbus/dbus/v5"
)

const (
	itemPath  = dbus.ObjectPath("/StatusNotifierItem")
	menuPath  = dbus.ObjectPath("/MenuBar")
	itemIface = "org.kde.StatusNotifierItem"
	menuIface = "com.canonical.dbusmenu"
	propIface = "org.freedesktop.DBus.Properties"
	watcher   = "org.kde.StatusNotifierWatcher"
	busName   = "org.freedesktop.DBus"
	Icon      = "dev.hoangducdt.sell.get"
	patience  = 5 * time.Second
	comeBack  = time.Minute
)

type Entry struct {
	Do, Label string
	Off       bool
}

type Face struct {
	Title, Tip string
	Menu       []Entry
}

func (f Face) same(o Face) bool {
	return f.Title == o.Title && f.Tip == o.Tip && slices.Equal(f.Menu, o.Menu)
}

type tip struct {
	Icon   string
	Pixmap []pixmap
	Title  string
	Text   string
}

type pixmap struct {
	W, H int32
	Data []byte
}

type node struct {
	ID       int32
	Props    map[string]dbus.Variant
	Children []dbus.Variant
}

type row struct {
	ID    int32
	Props map[string]dbus.Variant
}

type press struct {
	ID   int32
	Type string
	Data dbus.Variant
	Time uint32
}

type Tray struct {
	mu       sync.Mutex
	conn     *dbus.Conn
	name     string
	face     Face
	revision uint32
	held     bool
	lost     time.Time
	do       func(string)
}

func address() string {
	if a := os.Getenv("DBUS_SESSION_BUS_ADDRESS"); a != "" {
		return a
	}
	path := filepath.Join(os.Getenv("XDG_RUNTIME_DIR"), "bus")
	if _, err := os.Stat(path); err != nil || !filepath.IsAbs(path) {
		return ""
	}
	return "unix:path=" + path
}

func Open(face Face, do func(string)) (*Tray, error) {
	at := address()
	if at == "" {
		return nil, errors.New("no session bus")
	}
	conn, err := dbus.Connect(at)
	if err != nil {
		return nil, err
	}
	t := &Tray{conn: conn, name: conn.Names()[0], face: face, revision: 1, do: do}
	err = errors.Join(
		conn.Export(item{t}, itemPath, itemIface),
		conn.Export(menu{t}, menuPath, menuIface),
		conn.Export(props{t.itemProps}, itemPath, propIface),
		conn.Export(props{menuProps}, menuPath, propIface),
		conn.AddMatchSignal(dbus.WithMatchInterface(busName), dbus.WithMatchMember("NameOwnerChanged"), dbus.WithMatchArg(0, watcher)),
	)
	if err != nil {
		conn.Close()
		return nil, err
	}
	changes := make(chan *dbus.Signal, 8)
	conn.Signal(changes)
	go func() {
		t.register()
		for s := range changes {
			if s.Name == busName+".NameOwnerChanged" && len(s.Body) == 3 {
				if owner, _ := s.Body[2].(string); owner == "" {
					t.mark(false)
				} else {
					t.register()
				}
			}
		}
		t.mark(false)
	}()
	return t, nil
}

func (t *Tray) mark(held bool) {
	t.mu.Lock()
	if t.held && !held {
		t.lost = time.Now()
	}
	t.held = held
	t.mu.Unlock()
}

func (t *Tray) register() {
	ctx, stop := context.WithTimeout(context.Background(), patience)
	defer stop()
	t.mark(t.conn.Object(watcher, "/StatusNotifierWatcher").CallWithContext(ctx, watcher+".RegisterStatusNotifierItem", dbus.FlagNoAutoStart, t.name).Err == nil)
}

func (t *Tray) Held() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.held
}

func (t *Tray) Expected() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.held || !t.lost.IsZero() && time.Since(t.lost) < comeBack
}

func (t *Tray) Close() { t.conn.Close() }

func (t *Tray) Show(face Face) {
	t.mu.Lock()
	old := t.face
	if old.same(face) {
		t.mu.Unlock()
		return
	}
	t.face = face
	changed := !slices.Equal(old.Menu, face.Menu)
	if changed {
		t.revision++
	}
	revision := t.revision
	t.mu.Unlock()
	t.conn.Emit(itemPath, itemIface+".NewTitle")
	t.conn.Emit(itemPath, itemIface+".NewToolTip")
	if changed {
		t.conn.Emit(menuPath, menuIface+".LayoutUpdated", revision, int32(0))
	}
}

func (t *Tray) shown() (Face, uint32) {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.face, t.revision
}

func (t *Tray) itemProps() map[string]dbus.Variant {
	f, _ := t.shown()
	return map[string]dbus.Variant{
		"Category":   dbus.MakeVariant("ApplicationStatus"),
		"Id":         dbus.MakeVariant("sell-get"),
		"Title":      dbus.MakeVariant(f.Title),
		"Status":     dbus.MakeVariant("Active"),
		"IconName":   dbus.MakeVariant(Icon),
		"ToolTip":    dbus.MakeVariant(tip{Pixmap: []pixmap{}, Title: f.Title, Text: f.Tip}),
		"ItemIsMenu": dbus.MakeVariant(false),
		"Menu":       dbus.MakeVariant(menuPath),
	}
}

func menuProps() map[string]dbus.Variant {
	return map[string]dbus.Variant{
		"Version":       dbus.MakeVariant(uint32(3)),
		"Status":        dbus.MakeVariant("normal"),
		"TextDirection": dbus.MakeVariant("ltr"),
		"IconThemePath": dbus.MakeVariant([]string{}),
	}
}

type props struct {
	all func() map[string]dbus.Variant
}

func (p props) Get(_, name string) (dbus.Variant, *dbus.Error) {
	v, ok := p.all()[name]
	if !ok {
		return v, dbus.NewError("org.freedesktop.DBus.Error.UnknownProperty", []any{name})
	}
	return v, nil
}

func (p props) GetAll(string) (map[string]dbus.Variant, *dbus.Error) { return p.all(), nil }

func (p props) Set(_, name string, _ dbus.Variant) *dbus.Error {
	return dbus.NewError("org.freedesktop.DBus.Error.PropertyReadOnly", []any{name})
}

type item struct{ t *Tray }

func (i item) Activate(int32, int32) *dbus.Error {
	go i.t.do("open")
	return nil
}
func (i item) SecondaryActivate(int32, int32) *dbus.Error { return nil }
func (i item) ContextMenu(int32, int32) *dbus.Error       { return nil }
func (i item) Scroll(int32, string) *dbus.Error           { return nil }

type menu struct{ t *Tray }

func (e Entry) props() map[string]dbus.Variant {
	if e.Do == "" {
		return map[string]dbus.Variant{"type": dbus.MakeVariant("separator")}
	}
	return map[string]dbus.Variant{"label": dbus.MakeVariant(e.Label), "enabled": dbus.MakeVariant(!e.Off)}
}

func (m menu) GetLayout(parent, _ int32, _ []string) (uint32, node, *dbus.Error) {
	f, revision := m.t.shown()
	if parent != 0 {
		if parent < 1 || int(parent) > len(f.Menu) {
			return revision, node{}, dbus.NewError("org.freedesktop.DBus.Error.InvalidArgs", []any{"no such entry"})
		}
		return revision, node{ID: parent, Props: f.Menu[parent-1].props(), Children: []dbus.Variant{}}, nil
	}
	root := node{Props: map[string]dbus.Variant{"children-display": dbus.MakeVariant("submenu")}, Children: []dbus.Variant{}}
	for i, e := range f.Menu {
		root.Children = append(root.Children, dbus.MakeVariant(node{ID: int32(i + 1), Props: e.props(), Children: []dbus.Variant{}}))
	}
	return revision, root, nil
}

func (m menu) GetGroupProperties(ids []int32, _ []string) ([]row, *dbus.Error) {
	f, _ := m.t.shown()
	out := []row{}
	for i, e := range f.Menu {
		if id := int32(i + 1); len(ids) == 0 || slices.Contains(ids, id) {
			out = append(out, row{id, e.props()})
		}
	}
	return out, nil
}

func (m menu) GetProperty(id int32, name string) (dbus.Variant, *dbus.Error) {
	f, _ := m.t.shown()
	if id >= 1 && int(id) <= len(f.Menu) {
		if v, ok := f.Menu[id-1].props()[name]; ok {
			return v, nil
		}
	}
	return dbus.Variant{}, dbus.NewError("org.freedesktop.DBus.Error.InvalidArgs", []any{name})
}

func (m menu) Event(id int32, kind string, _ dbus.Variant, _ uint32) *dbus.Error {
	f, _ := m.t.shown()
	if kind == "clicked" && id >= 1 && int(id) <= len(f.Menu) {
		if e := f.Menu[id-1]; e.Do != "" && !e.Off {
			go m.t.do(e.Do)
		}
	}
	return nil
}

func (m menu) EventGroup(all []press) ([]int32, *dbus.Error) {
	for _, p := range all {
		m.Event(p.ID, p.Type, p.Data, p.Time)
	}
	return []int32{}, nil
}

func (m menu) AboutToShow(int32) (bool, *dbus.Error) { return false, nil }

func (m menu) AboutToShowGroup([]int32) ([]int32, []int32, *dbus.Error) {
	return []int32{}, []int32{}, nil
}
