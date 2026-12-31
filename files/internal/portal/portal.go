package portal

import (
	"context"
	"errors"
	"os"
	"path"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/godbus/dbus/v5"
	"github.com/godbus/dbus/v5/introspect"
	"github.com/godbus/dbus/v5/prop"

	"sell-files/internal/paths"
)

const (
	BusName          = "org.freedesktop.impl.portal.desktop.sell"
	ObjectPath       = dbus.ObjectPath("/org/freedesktop/portal/desktop")
	Interface        = "org.freedesktop.impl.portal.FileChooser"
	RequestInterface = "org.freedesktop.impl.portal.Request"
	version          = uint32(4)
)

var SystemBackends = []string{"org.freedesktop.impl.portal.desktop.gtk"}

type Rule struct {
	Kind    uint32
	Pattern string
}

type Filter struct {
	Name  string
	Rules []Rule
}

type Choice struct {
	ID      string
	Label   string
	Options []struct{ ID, Label string }
	Default string
}

type jsonFilter struct {
	Name  string   `json:"name"`
	Rules [][2]any `json:"rules"`
}

type Ask struct {
	Mode      string       `json:"mode"`
	Title     string       `json:"title,omitempty"`
	Label     string       `json:"label,omitempty"`
	Multiple  bool         `json:"multiple,omitempty"`
	Directory bool         `json:"directory,omitempty"`
	Filters   []jsonFilter `json:"filters,omitempty"`
	Filter    int          `json:"filter"`
	Name      string       `json:"name,omitempty"`
	Folder    string       `json:"folder,omitempty"`
	Files     []string     `json:"files,omitempty"`
	filters   []Filter
}

type Answer struct {
	URIs   []string `json:"uris"`
	Filter int      `json:"filter"`
}

type Picker interface {
	Pick(ctx context.Context, a Ask) (Answer, bool, error)
}

var modes = map[string]string{"OpenFile": "open", "SaveFile": "save", "SaveFiles": "saveFiles"}

func option[T any](opts map[string]dbus.Variant, key string) (T, bool) {
	var zero T
	v, ok := opts[key]
	if !ok {
		return zero, false
	}
	t, ok := v.Value().(T)
	return t, ok
}

func filterOption(opts map[string]dbus.Variant, key string) (Filter, bool) {
	v, ok := opts[key]
	if !ok {
		return Filter{}, false
	}
	var f Filter
	return f, dbus.Store([]any{v.Value()}, &f) == nil
}

func filtersOption(opts map[string]dbus.Variant) []Filter {
	v, ok := opts["filters"]
	if !ok {
		return nil
	}
	var fs []Filter
	if dbus.Store([]any{v.Value()}, &fs) != nil {
		return nil
	}
	return fs
}

func choicesOption(opts map[string]dbus.Variant) []Choice {
	v, ok := opts["choices"]
	if !ok {
		return nil
	}
	var cs []Choice
	if dbus.Store([]any{v.Value()}, &cs) != nil {
		return nil
	}
	return cs
}

func bytePath(b []byte) string { return strings.TrimRight(string(b), "\x00") }

func absEncoded(p string) string {
	if !strings.HasPrefix(p, "/") {
		return ""
	}
	return paths.Encode(path.Clean(p))
}

func sameFilter(a, b Filter) bool {
	if a.Name != b.Name || len(a.Rules) != len(b.Rules) {
		return false
	}
	for i := range a.Rules {
		if a.Rules[i] != b.Rules[i] {
			return false
		}
	}
	return true
}

func askFrom(method, title string, opts map[string]dbus.Variant) Ask {
	a := Ask{Mode: modes[method], Title: title, Filter: -1}
	a.Label, _ = option[string](opts, "accept_label")
	if a.Mode == "open" {
		a.Multiple, _ = option[bool](opts, "multiple")
		a.Directory, _ = option[bool](opts, "directory")
	}
	if a.Mode != "saveFiles" {
		a.filters = filtersOption(opts)
		if cur, ok := filterOption(opts, "current_filter"); ok {
			a.Filter = -1
			for i, f := range a.filters {
				if sameFilter(f, cur) {
					a.Filter = i
				}
			}
			if a.Filter < 0 {
				a.filters = append(a.filters, cur)
				a.Filter = len(a.filters) - 1
			}
		} else if len(a.filters) > 0 {
			a.Filter = 0
		}
	}
	for _, f := range a.filters {
		jf := jsonFilter{Name: f.Name, Rules: [][2]any{}}
		for _, r := range f.Rules {
			jf.Rules = append(jf.Rules, [2]any{r.Kind, r.Pattern})
		}
		a.Filters = append(a.Filters, jf)
	}
	if b, ok := option[[]byte](opts, "current_folder"); ok {
		a.Folder = absEncoded(bytePath(b))
	}
	if a.Mode == "save" {
		a.Name, _ = option[string](opts, "current_name")
		if b, ok := option[[]byte](opts, "current_file"); ok {
			if f := bytePath(b); strings.HasPrefix(f, "/") {
				if a.Folder == "" {
					a.Folder = absEncoded(path.Dir(f))
				}
				if a.Name == "" {
					a.Name = path.Base(f)
				}
			}
		}
	}
	if a.Mode == "saveFiles" {
		files, _ := option[[][]byte](opts, "files")
		for _, b := range files {
			if n := bytePath(b); paths.ValidName(n) {
				a.Files = append(a.Files, paths.Encode(n))
			}
		}
	}
	return a
}

func goodURI(u string) bool {
	if !strings.HasPrefix(u, "file:///") {
		return false
	}
	for _, c := range u {
		if c < 0x20 || c == 0x7f {
			return false
		}
	}
	return true
}

func resultsFrom(a Ask, ans Answer, opts map[string]dbus.Variant) (map[string]dbus.Variant, bool) {
	if len(ans.URIs) == 0 {
		return nil, false
	}
	for _, u := range ans.URIs {
		if !goodURI(u) {
			return nil, false
		}
	}
	r := map[string]dbus.Variant{"uris": dbus.MakeVariant(ans.URIs)}
	if ans.Filter >= 0 && ans.Filter < len(a.filters) {
		r["current_filter"] = dbus.MakeVariant(a.filters[ans.Filter])
	}
	if cs := choicesOption(opts); len(cs) > 0 {
		picked := make([]struct{ ID, Value string }, 0, len(cs))
		for _, c := range cs {
			picked = append(picked, struct{ ID, Value string }{c.ID, c.Default})
		}
		r["choices"] = dbus.MakeVariant(picked)
	}
	return r, true
}

type request struct{ cancel context.CancelFunc }

func (r *request) Close() *dbus.Error {
	r.cancel()
	return nil
}

type Service struct {
	conn     *dbus.Conn
	pick     Picker
	fallback []string
	idle     time.Duration
	mu       sync.Mutex
	busy     int
	timer    *time.Timer
	done     chan struct{}
	once     sync.Once
	next     uint64
}

func Start(conn *dbus.Conn, pick Picker, fallback []string, share Sharer, idle time.Duration) (*Service, error) {
	s := &Service{conn: conn, pick: pick, fallback: fallback, idle: idle, done: make(chan struct{})}
	if err := conn.Export(s, ObjectPath, Interface); err != nil {
		return nil, err
	}
	s.mu.Lock()
	s.timer = time.AfterFunc(idle, s.leaveIfIdle)
	s.mu.Unlock()
	props := deskProps()
	props[Interface] = map[string]*prop.Prop{"version": {Value: version, Writable: false, Emit: prop.EmitFalse}}
	props[castInterface] = castProps()
	cast, err := newCast(s, share)
	if err != nil {
		return nil, err
	}
	home, _ := os.UserHomeDir()
	desk := &Desk{svc: s, cast: cast, share: share, home: home, run: Run}
	if err := desk.export(); err != nil {
		return nil, err
	}
	pr, err := prop.Export(conn, ObjectPath, props)
	if err != nil {
		return nil, err
	}
	node := &introspect.Node{Name: string(ObjectPath), Interfaces: []introspect.Interface{introspect.IntrospectData, prop.IntrospectData,
		{Name: Interface, Methods: introspect.Methods(s), Properties: pr.Introspection(Interface)}}}
	parts := desk.parts()
	parts[castInterface] = cast
	for name, v := range parts {
		node.Interfaces = append(node.Interfaces, introspect.Interface{Name: name, Methods: introspect.Methods(v), Properties: pr.Introspection(name)})
	}
	if err := conn.Export(introspect.NewIntrospectable(node), ObjectPath, "org.freedesktop.DBus.Introspectable"); err != nil {
		return nil, err
	}
	reply, err := conn.RequestName(BusName, dbus.NameFlagDoNotQueue)
	if err != nil {
		return nil, err
	}
	if reply != dbus.RequestNameReplyPrimaryOwner {
		return nil, errors.New("portal: " + BusName + " is already owned")
	}
	context.AfterFunc(conn.Context(), s.Stop)
	return s, nil
}

func (s *Service) Done() <-chan struct{} { return s.done }

func (s *Service) Stop() {
	s.once.Do(func() {
		s.mu.Lock()
		s.timer.Stop()
		s.mu.Unlock()
		_, _ = s.conn.ReleaseName(BusName)
		close(s.done)
	})
}

func (s *Service) leaveIfIdle() {
	s.mu.Lock()
	idle := s.busy == 0
	s.mu.Unlock()
	if idle {
		s.Stop()
	}
}

func (s *Service) enter() {
	s.mu.Lock()
	s.busy++
	s.timer.Stop()
	s.mu.Unlock()
}

func (s *Service) leave() {
	s.mu.Lock()
	s.busy--
	if s.busy == 0 {
		s.timer.Reset(s.idle)
	}
	s.mu.Unlock()
}

func (s *Service) stranger(sender dbus.Sender) *dbus.Error {
	ctx, stop := context.WithTimeout(s.conn.Context(), 5*time.Second)
	defer stop()
	var owner string
	if err := s.conn.BusObject().CallWithContext(ctx, "org.freedesktop.DBus.GetNameOwner", 0, portalName).Store(&owner); err != nil || owner == "" || owner != string(sender) {
		return dbus.NewError("org.freedesktop.DBus.Error.AccessDenied", []any{"only " + portalName + " may ask"})
	}
	return nil
}

func (s *Service) open(handle dbus.ObjectPath) (context.Context, func()) {
	s.enter()
	ctx, cancel := context.WithCancel(s.conn.Context())
	shown := handle.IsValid() && s.conn.Export(&request{cancel: cancel}, handle, RequestInterface) == nil
	return ctx, func() {
		cancel()
		if shown {
			_ = s.conn.Export(nil, handle, RequestInterface)
		}
		s.leave()
	}
}

func (s *Service) handle(method string, handle dbus.ObjectPath, app, parent, title string, opts map[string]dbus.Variant) (uint32, map[string]dbus.Variant, *dbus.Error) {
	ctx, done := s.open(handle)
	defer done()
	a := askFrom(method, title, opts)
	ans, chosen, err := s.pick.Pick(ctx, a)
	if ctx.Err() != nil {
		return 1, map[string]dbus.Variant{}, nil
	}
	if err != nil {
		return s.forward(ctx, method, app, parent, title, opts)
	}
	if !chosen {
		return 1, map[string]dbus.Variant{}, nil
	}
	if r, ok := resultsFrom(a, ans, opts); ok {
		return 0, r, nil
	}
	return 2, map[string]dbus.Variant{}, nil
}

func retyped(m map[string]dbus.Variant) map[string]dbus.Variant {
	out := make(map[string]dbus.Variant, len(m))
	for k, v := range m {
		out[k] = v
		var filters []Filter
		var filter Filter
		var asked []Choice
		switch k {
		case "filters":
			if dbus.Store([]any{v.Value()}, &filters) == nil {
				out[k] = dbus.MakeVariant(filters)
			}
		case "current_filter":
			if dbus.Store([]any{v.Value()}, &filter) == nil {
				out[k] = dbus.MakeVariant(filter)
			}
		case "choices":
			if dbus.Store([]any{v.Value()}, &asked) == nil {
				out[k] = dbus.MakeVariant(asked)
				continue
			}
			if raw, ok := v.Value().([][]any); ok {
				pairs := make([]struct{ ID, Value string }, 0, len(raw))
				for _, r := range raw {
					var one struct{ ID, Value string }
					if dbus.Store([]any{r}, &one) == nil {
						pairs = append(pairs, one)
					}
				}
				out[k] = dbus.MakeVariant(pairs)
			}
		}
	}
	return out
}

func (s *Service) forward(ctx context.Context, method, app, parent, title string, opts map[string]dbus.Variant) (uint32, map[string]dbus.Variant, *dbus.Error) {
	opts = retyped(opts)
	for _, name := range s.fallback {
		s.mu.Lock()
		s.next++
		h := dbus.ObjectPath("/org/freedesktop/portal/desktop/request/sell/r" + strconv.FormatUint(s.next, 10))
		s.mu.Unlock()
		stop := context.AfterFunc(ctx, func() { _ = s.conn.Object(name, h).Call(RequestInterface+".Close", 0).Err })
		var code uint32
		var res map[string]dbus.Variant
		err := s.conn.Object(name, ObjectPath).CallWithContext(context.WithoutCancel(ctx), Interface+"."+method, 0, h, app, parent, title, opts).Store(&code, &res)
		stop()
		if err == nil {
			if res == nil {
				res = map[string]dbus.Variant{}
			}
			return code, retyped(res), nil
		}
	}
	return 2, map[string]dbus.Variant{}, nil
}

func (s *Service) OpenFile(handle dbus.ObjectPath, app, parent, title string, opts map[string]dbus.Variant) (uint32, map[string]dbus.Variant, *dbus.Error) {
	return s.handle("OpenFile", handle, app, parent, title, opts)
}

func (s *Service) SaveFile(handle dbus.ObjectPath, app, parent, title string, opts map[string]dbus.Variant) (uint32, map[string]dbus.Variant, *dbus.Error) {
	return s.handle("SaveFile", handle, app, parent, title, opts)
}

func (s *Service) SaveFiles(handle dbus.ObjectPath, app, parent, title string, opts map[string]dbus.Variant) (uint32, map[string]dbus.Variant, *dbus.Error) {
	return s.handle("SaveFiles", handle, app, parent, title, opts)
}
