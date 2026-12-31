package portal

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/godbus/dbus/v5"
	"github.com/godbus/dbus/v5/prop"
)

const (
	castInterface    = "org.freedesktop.impl.portal.ScreenCast"
	sessionInterface = "org.freedesktop.impl.portal.Session"
	mutterBus        = "org.gnome.Mutter.ScreenCast"
	mutterPath       = dbus.ObjectPath("/org/gnome/Mutter/ScreenCast")
	mutterSession    = mutterBus + ".Session"
	mutterStream     = mutterBus + ".Stream"
	shellBus         = "org.gnome.Shell.Introspect"
	shellPath        = dbus.ObjectPath("/org/gnome/Shell/Introspect")
	kindMonitor      = uint32(1)
	kindWindow       = uint32(2)
	castVersion      = uint32(5)
	vendor           = "hoangducdt-sell"
	portalName       = "org.freedesktop.portal.Desktop"
	streamWait       = 10 * time.Second
	passLife         = 10 * time.Second
)

type Source struct {
	Key   string `json:"key"`
	Kind  uint32 `json:"kind"`
	App   string `json:"app,omitempty"`
	Title string `json:"title,omitempty"`
	id    uint64
}

type ShareAsk struct {
	Mode     string   `json:"mode"`
	App      string   `json:"app,omitempty"`
	Sources  []Source `json:"sources,omitempty"`
	Multiple bool     `json:"multiple,omitempty"`
	Keep     bool     `json:"keep,omitempty"`
	Image    string   `json:"image,omitempty"`
	Area     bool     `json:"area,omitempty"`
}

type ShareAnswer struct {
	Keys []string `json:"keys"`
	Keep bool     `json:"keep"`
}

type Sharer interface {
	Share(ctx context.Context, a ShareAsk) (ShareAnswer, bool, error)
	Monitors(ctx context.Context) ([]Source, error)
}

type stream struct {
	Node  uint32
	Props map[string]dbus.Variant
}

type pair struct{ X, Y int32 }

type kept struct {
	Vendor  string
	Version uint32
	Data    dbus.Variant
}

type session struct {
	handle   dbus.ObjectPath
	owner    string
	types    uint32
	cursor   uint32
	multiple bool
	persist  uint32
	restore  []Source
	code     string
	pass     string
	mutter   dbus.ObjectPath
	started  bool
	over     chan struct{}
}

type pass struct {
	app    string
	keys   []string
	closed time.Time
}

type Cast struct {
	svc      *Service
	conn     *dbus.Conn
	share    Sharer
	mu       sync.Mutex
	sessions map[dbus.ObjectPath]*session
	nodes    map[dbus.ObjectPath]chan uint32
	passes   map[string]*pass
}

func castProps() map[string]*prop.Prop {
	return map[string]*prop.Prop{
		"version":              {Value: castVersion, Emit: prop.EmitFalse},
		"AvailableSourceTypes": {Value: kindMonitor | kindWindow, Emit: prop.EmitFalse},
		"AvailableCursorModes": {Value: uint32(7), Emit: prop.EmitFalse},
	}
}

func newCast(s *Service, share Sharer) (*Cast, error) {
	c := &Cast{svc: s, conn: s.conn, share: share, sessions: map[dbus.ObjectPath]*session{}, nodes: map[dbus.ObjectPath]chan uint32{}, passes: map[string]*pass{}}
	for _, m := range [][]dbus.MatchOption{
		{dbus.WithMatchInterface(mutterStream), dbus.WithMatchMember("PipeWireStreamAdded")},
		{dbus.WithMatchInterface(mutterSession), dbus.WithMatchMember("Closed")},
		{dbus.WithMatchInterface("org.freedesktop.DBus"), dbus.WithMatchMember("NameOwnerChanged")},
	} {
		if err := s.conn.AddMatchSignal(m...); err != nil {
			return nil, err
		}
	}
	ch := make(chan *dbus.Signal, 64)
	s.conn.Signal(ch)
	go c.listen(ch)
	return c, s.conn.Export(c, ObjectPath, castInterface)
}

func (c *Cast) listen(ch chan *dbus.Signal) {
	for sig := range ch {
		switch sig.Name {
		case mutterStream + ".PipeWireStreamAdded":
			if len(sig.Body) == 0 {
				continue
			}
			node, ok := sig.Body[0].(uint32)
			c.mu.Lock()
			to := c.nodes[sig.Path]
			c.mu.Unlock()
			if ok && to != nil {
				select {
				case to <- node:
				default:
				}
			}
		case mutterSession + ".Closed":
			c.mu.Lock()
			var gone *session
			for _, s := range c.sessions {
				if s.mutter == sig.Path {
					gone = s
				}
			}
			c.mu.Unlock()
			if gone != nil {
				_ = c.conn.Emit(gone.handle, sessionInterface+".Closed")
				c.drop(gone, false)
			}
		case "org.freedesktop.DBus.NameOwnerChanged":
			if len(sig.Body) < 3 || sig.Body[2] != "" {
				continue
			}
			if sig.Body[0] == mutterBus {
				c.svc.Stop()
				continue
			}
			var lost []*session
			c.mu.Lock()
			for _, s := range c.sessions {
				if s.owner == sig.Body[0] {
					lost = append(lost, s)
				}
			}
			c.mu.Unlock()
			for _, s := range lost {
				c.drop(s, true)
			}
		}
	}
}

func (c *Cast) drop(s *session, stop bool) {
	c.mu.Lock()
	if c.sessions[s.handle] != s {
		c.mu.Unlock()
		return
	}
	delete(c.sessions, s.handle)
	delete(c.passes, s.pass)
	mutter := s.mutter
	close(s.over)
	c.mu.Unlock()
	_ = c.conn.Export(nil, s.handle, sessionInterface)
	if stop && mutter != "" {
		go c.conn.Object(mutterBus, mutter).Call(mutterSession+".Stop", 0)
	}
	c.svc.leave()
}

type closer struct {
	c *Cast
	s *session
}

func (x closer) Close(sender dbus.Sender) *dbus.Error {
	if x.s.owner != string(sender) {
		return dbus.NewError("org.freedesktop.DBus.Error.AccessDenied", []any{"not your session"})
	}
	x.c.mu.Lock()
	if p := x.c.passes[x.s.pass]; p != nil {
		p.closed = time.Now()
		x.s.pass = ""
	}
	x.c.mu.Unlock()
	x.c.drop(x.s, true)
	return nil
}

func (c *Cast) find(handle dbus.ObjectPath, sender dbus.Sender) *session {
	c.mu.Lock()
	defer c.mu.Unlock()
	s := c.sessions[handle]
	if s == nil || s.owner != string(sender) {
		return nil
	}
	return s
}

func (c *Cast) handOn(s *session, app string, picked []Source) string {
	p := &pass{app: app}
	for _, x := range picked {
		p.keys = append(p.keys, x.Key)
	}
	code := rand.Text()
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.sessions[s.handle] == s {
		s.pass = code
		c.passes[code] = p
	}
	return code
}

func (c *Cast) redeem(code, app string, now time.Time) []string {
	for k, p := range c.passes {
		if !p.closed.IsZero() && now.Sub(p.closed) > passLife {
			delete(c.passes, k)
		}
	}
	p := c.passes[code]
	delete(c.passes, code)
	if p == nil || p.app != app {
		return nil
	}
	return p.keys
}

func none() map[string]dbus.Variant { return map[string]dbus.Variant{} }

func (c *Cast) CreateSession(sender dbus.Sender, handle, sessionHandle dbus.ObjectPath, app string, opts map[string]dbus.Variant) (uint32, map[string]dbus.Variant, *dbus.Error) {
	if err := c.svc.stranger(sender); err != nil {
		return 2, none(), err
	}
	if !sessionHandle.IsValid() || sessionHandle == ObjectPath {
		return 2, none(), nil
	}
	s := &session{handle: sessionHandle, owner: string(sender), types: kindMonitor, cursor: 1, over: make(chan struct{})}
	c.mu.Lock()
	if c.sessions[sessionHandle] != nil {
		c.mu.Unlock()
		return 2, none(), nil
	}
	c.sessions[sessionHandle] = s
	c.mu.Unlock()
	c.svc.enter()
	if err := c.conn.Export(closer{c, s}, sessionHandle, sessionInterface); err != nil {
		c.drop(s, false)
		return 2, none(), nil
	}
	return 0, map[string]dbus.Variant{"session_id": dbus.MakeVariant(strings.TrimPrefix(string(sessionHandle), "/org/freedesktop/portal/desktop/session/"))}, nil
}

func (c *Cast) SelectSources(sender dbus.Sender, handle, sessionHandle dbus.ObjectPath, app string, opts map[string]dbus.Variant) (uint32, map[string]dbus.Variant, *dbus.Error) {
	if err := c.svc.stranger(sender); err != nil {
		return 2, none(), err
	}
	s := c.find(sessionHandle, sender)
	types, asked := option[uint32](opts, "types")
	if !asked || types == 0 {
		types = kindMonitor
	}
	cursor, set := option[uint32](opts, "cursor_mode")
	if !set {
		cursor = 1
	}
	if types &= kindMonitor | kindWindow; s == nil || types == 0 || cursor != 1 && cursor != 2 && cursor != 4 {
		return 2, none(), nil
	}
	multiple, _ := option[bool](opts, "multiple")
	persist, _ := option[uint32](opts, "persist_mode")
	var old []Source
	var code string
	if v, ok := opts["restore_data"]; ok {
		var k kept
		if dbus.Store([]any{v.Value()}, &k) == nil && k.Vendor == vendor {
			text, _ := k.Data.Value().(string)
			switch k.Version {
			case 1:
				_ = json.Unmarshal([]byte(text), &old)
			case 2:
				code = text
			}
		}
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if s.started {
		return 2, none(), nil
	}
	s.types, s.cursor, s.multiple, s.persist, s.restore = types, cursor, multiple, min(persist, 2), old
	s.code = code
	return 0, none(), nil
}

func (c *Cast) windows(ctx context.Context) ([]Source, error) {
	var all map[uint64]map[string]dbus.Variant
	if err := c.conn.Object(shellBus, shellPath).CallWithContext(ctx, shellBus+".GetWindows", 0).Store(&all); err != nil {
		return nil, err
	}
	out := make([]Source, 0, len(all))
	for id, w := range all {
		title, _ := option[string](w, "title")
		app, _ := option[string](w, "app-id")
		out = append(out, Source{Key: "w" + strconv.FormatUint(id, 10), Kind: kindWindow, App: strings.TrimSuffix(app, ".desktop"), Title: title, id: id})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].id < out[j].id })
	return out, nil
}

func (c *Cast) sources(ctx context.Context, types uint32) ([]Source, error) {
	var out []Source
	var trouble error
	if types&kindMonitor != 0 {
		list, err := c.share.Monitors(ctx)
		out, trouble = append(out, list...), err
	}
	if types&kindWindow != 0 {
		list, err := c.windows(ctx)
		out, trouble = append(out, list...), errors.Join(trouble, err)
	}
	if len(out) == 0 {
		return nil, errors.Join(errors.New("nothing to share"), trouble)
	}
	return out, nil
}

func recall(old, now []Source, multiple bool) []Source {
	if len(old) == 0 || len(old) > 1 && !multiple {
		return nil
	}
	var out []Source
	taken := map[string]bool{}
	for _, o := range old {
		var hit []Source
		for _, n := range now {
			if n.Kind == o.Kind && n.App == o.App && n.Title == o.Title {
				hit = append(hit, n)
			}
		}
		if len(hit) != 1 || taken[hit[0].Key] {
			return nil
		}
		taken[hit[0].Key] = true
		out = append(out, hit[0])
	}
	return out
}

func chosen(now []Source, keys []string, multiple bool) []Source {
	var out []Source
	for _, n := range now {
		for _, k := range keys {
			if n.Key == k {
				out = append(out, n)
				break
			}
		}
	}
	if len(out) > 1 && !multiple {
		return nil
	}
	return out
}

func (c *Cast) Start(sender dbus.Sender, handle, sessionHandle dbus.ObjectPath, app, parent string, opts map[string]dbus.Variant) (uint32, map[string]dbus.Variant, *dbus.Error) {
	if err := c.svc.stranger(sender); err != nil {
		return 2, none(), err
	}
	s := c.find(sessionHandle, sender)
	if s == nil {
		return 2, none(), nil
	}
	c.mu.Lock()
	again := s.started
	s.started = true
	c.mu.Unlock()
	if again {
		return 2, none(), nil
	}
	ctx, done := c.svc.open(handle)
	defer done()
	ctx, stop := context.WithCancel(ctx)
	defer stop()
	go func() {
		select {
		case <-s.over:
			stop()
		case <-ctx.Done():
		}
	}()
	now, err := c.sources(ctx, s.types)
	if err != nil {
		c.drop(s, true)
		return 2, none(), nil
	}
	c.mu.Lock()
	passed := c.redeem(s.code, app, time.Now())
	c.mu.Unlock()
	picked, keep := recall(s.restore, now, s.multiple), true
	if len(passed) > 0 {
		if picked = chosen(now, passed, s.multiple); len(picked) != len(passed) {
			picked = nil
		}
		keep = false
	}
	handed := picked != nil && !keep
	if picked == nil {
		ans, ok, err := c.share.Share(ctx, ShareAsk{Mode: "cast", App: app, Sources: now, Multiple: s.multiple, Keep: s.persist > 0})
		if err != nil || ctx.Err() != nil || !ok {
			c.drop(s, true)
			if err != nil && ctx.Err() == nil {
				return 2, none(), nil
			}
			return 1, none(), nil
		}
		picked, keep = chosen(now, ans.Keys, s.multiple), ans.Keep
	}
	streams, err := c.record(ctx, s, picked)
	if err != nil {
		c.drop(s, true)
		return 2, none(), nil
	}
	res := map[string]dbus.Variant{"streams": dbus.MakeVariant(streams), "persist_mode": dbus.MakeVariant(uint32(0))}
	if keep && s.persist > 0 {
		b, _ := json.Marshal(picked)
		res["persist_mode"] = dbus.MakeVariant(s.persist)
		res["restore_data"] = dbus.MakeVariant(kept{vendor, 1, dbus.MakeVariant(string(b))})
	}
	if !keep && !handed && s.persist == 1 {
		res["persist_mode"] = dbus.MakeVariant(s.persist)
		res["restore_data"] = dbus.MakeVariant(kept{vendor, 2, dbus.MakeVariant(c.handOn(s, app, picked))})
	}
	return 0, res, nil
}

func (c *Cast) record(ctx context.Context, s *session, picked []Source) ([]stream, error) {
	if len(picked) == 0 {
		return nil, errors.New("nothing picked")
	}
	ctx, stop := context.WithTimeout(ctx, streamWait)
	defer stop()
	var at dbus.ObjectPath
	if err := c.conn.Object(mutterBus, mutterPath).CallWithContext(ctx, mutterBus+".CreateSession", 0, none()).Store(&at); err != nil {
		return nil, err
	}
	c.mu.Lock()
	alive := c.sessions[s.handle] == s
	if alive {
		s.mutter = at
	}
	c.mu.Unlock()
	mutter := c.conn.Object(mutterBus, at)
	if !alive {
		mutter.Call(mutterSession+".Stop", 0)
		return nil, context.Canceled
	}
	cursor := map[uint32]uint32{1: 0, 2: 1, 4: 2}[s.cursor]
	paths := make([]dbus.ObjectPath, len(picked))
	waits := make([]chan uint32, len(picked))
	defer func() {
		c.mu.Lock()
		for _, p := range paths {
			delete(c.nodes, p)
		}
		c.mu.Unlock()
	}()
	for i, p := range picked {
		props := map[string]dbus.Variant{"cursor-mode": dbus.MakeVariant(cursor)}
		var call *dbus.Call
		if p.Kind == kindWindow {
			props["window-id"] = dbus.MakeVariant(p.id)
			call = mutter.CallWithContext(ctx, mutterSession+".RecordWindow", 0, props)
		} else {
			call = mutter.CallWithContext(ctx, mutterSession+".RecordMonitor", 0, p.Key[1:], props)
		}
		if err := call.Store(&paths[i]); err != nil {
			return nil, err
		}
		waits[i] = make(chan uint32, 1)
		c.mu.Lock()
		c.nodes[paths[i]] = waits[i]
		c.mu.Unlock()
	}
	if err := mutter.CallWithContext(ctx, mutterSession+".Start", 0).Err; err != nil {
		return nil, err
	}
	out := make([]stream, 0, len(picked))
	for i, p := range picked {
		select {
		case node := <-waits[i]:
			props := map[string]dbus.Variant{"source_type": dbus.MakeVariant(p.Kind), "id": dbus.MakeVariant(p.Key)}
			var about map[string]dbus.Variant
			if v, err := c.conn.Object(mutterBus, paths[i]).GetProperty(mutterStream + ".Parameters"); err == nil {
				_ = v.Store(&about)
			}
			for _, k := range []string{"position", "size"} {
				var at pair
				if v, ok := about[k]; ok && (k == "size" || p.Kind == kindMonitor) && dbus.Store([]any{v.Value()}, &at) == nil && (k == "position" || at.X > 1 && at.Y > 1) {
					props[k] = dbus.MakeVariant(at)
				}
			}
			out = append(out, stream{node, props})
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
	return out, nil
}
