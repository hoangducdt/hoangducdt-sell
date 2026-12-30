package mpris

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"reflect"
	"sync"
	"time"

	"github.com/godbus/dbus/v5"
	"github.com/godbus/dbus/v5/introspect"
)

const (
	Prefix     = "org.mpris.MediaPlayer2."
	ObjectPath = dbus.ObjectPath("/org/mpris/MediaPlayer2")
	rootIface  = "org.mpris.MediaPlayer2"
	playIface  = "org.mpris.MediaPlayer2.Player"
	propIface  = "org.freedesktop.DBus.Properties"
	trackRoot  = "/dev/hoangducdt/sell/play/track"
	maxLine    = 1 << 20
)

type State struct {
	Playing  bool    `json:"playing"`
	Loaded   bool    `json:"loaded"`
	Stopped  bool    `json:"stopped"`
	URI      string  `json:"uri"`
	Title    string  `json:"title"`
	Artist   string  `json:"artist"`
	Album    string  `json:"album"`
	Art      string  `json:"art"`
	Length   int64   `json:"length"`
	Position int64   `json:"position"`
	Rate     float64 `json:"rate"`
	Volume   float64 `json:"volume"`
	Loop     string  `json:"loop"`
	Next     bool    `json:"next"`
	Prev     bool    `json:"prev"`
	Seekable bool    `json:"seekable"`
	Seeked   bool    `json:"seeked"`
}

type Player struct {
	mu    sync.Mutex
	s     State
	at    time.Time
	track int
	now   func() time.Time

	outMu sync.Mutex
	out   *json.Encoder
	conn  *dbus.Conn
}

func New(conn *dbus.Conn, out io.Writer) *Player {
	p := &Player{conn: conn, out: json.NewEncoder(out), now: time.Now, s: State{Rate: 1, Volume: 1}}
	p.out.SetEscapeHTML(false)
	p.at = p.now()
	return p
}

func (p *Player) send(do string, to any) {
	p.outMu.Lock()
	defer p.outMu.Unlock()
	m := map[string]any{"do": do}
	if to != nil {
		m["to"] = to
	}
	_ = p.out.Encode(m)
}

func (p *Player) position() int64 {
	at := p.s.Position
	if p.s.Playing {
		at += int64(float64(p.now().Sub(p.at).Milliseconds()) * p.s.Rate)
	}
	if p.s.Length > 0 {
		at = min(at, p.s.Length)
	}
	return max(0, at)
}

func (p *Player) trackID() dbus.ObjectPath {
	return dbus.ObjectPath(fmt.Sprintf("%s/%d", trackRoot, p.track))
}

func (p *Player) metadata() map[string]dbus.Variant {
	if !p.s.Loaded {
		return map[string]dbus.Variant{"mpris:trackid": dbus.MakeVariant(dbus.ObjectPath("/org/mpris/MediaPlayer2/TrackList/NoTrack"))}
	}
	m := map[string]dbus.Variant{
		"mpris:trackid": dbus.MakeVariant(p.trackID()),
		"xesam:title":   dbus.MakeVariant(p.s.Title),
		"xesam:url":     dbus.MakeVariant(p.s.URI),
	}
	if p.s.Length > 0 {
		m["mpris:length"] = dbus.MakeVariant(p.s.Length * 1000)
	}
	if p.s.Artist != "" {
		m["xesam:artist"] = dbus.MakeVariant([]string{p.s.Artist})
	}
	if p.s.Album != "" {
		m["xesam:album"] = dbus.MakeVariant(p.s.Album)
	}
	if p.s.Art != "" {
		m["mpris:artUrl"] = dbus.MakeVariant(p.s.Art)
	}
	return m
}

func (p *Player) status() string {
	switch {
	case !p.s.Loaded, p.s.Stopped:
		return "Stopped"
	case p.s.Playing:
		return "Playing"
	}
	return "Paused"
}

var loops = map[string]string{"none": "None", "list": "Playlist", "one": "Track"}

func (p *Player) loop() string {
	if l := loops[p.s.Loop]; l != "" {
		return l
	}
	return "None"
}

func (p *Player) props(iface string) map[string]dbus.Variant {
	v := dbus.MakeVariant
	switch iface {
	case rootIface:
		return map[string]dbus.Variant{
			"CanQuit": v(true), "CanRaise": v(true), "HasTrackList": v(false), "Identity": v("Sell"), "DesktopEntry": v("dev.hoangducdt.sell.play"),
			"SupportedUriSchemes": v([]string{"file"}), "SupportedMimeTypes": v([]string{}),
		}
	case playIface:
		return map[string]dbus.Variant{
			"PlaybackStatus": v(p.status()), "LoopStatus": v(p.loop()), "Rate": v(p.s.Rate), "Metadata": v(p.metadata()), "Volume": v(p.s.Volume),
			"Position": v(p.position() * 1000), "MinimumRate": v(0.25), "MaximumRate": v(4.0),
			"CanGoNext": v(p.s.Next), "CanGoPrevious": v(p.s.Prev), "CanPlay": v(p.s.Loaded), "CanPause": v(p.s.Loaded), "CanSeek": v(p.s.Seekable), "CanControl": v(true),
		}
	}
	return nil
}

func (p *Player) Update(s State) {
	p.mu.Lock()
	before := p.props(playIface)
	if s.URI != p.s.URI || s.Loaded != p.s.Loaded {
		p.track++
	}
	if s.Rate <= 0 {
		s.Rate = 1
	}
	p.s, p.at = s, p.now()
	after := p.props(playIface)
	at := p.position() * 1000
	p.mu.Unlock()
	changed := map[string]dbus.Variant{}
	for k, v := range after {
		if k != "Position" && !reflect.DeepEqual(v, before[k]) {
			changed[k] = v
		}
	}
	if len(changed) > 0 {
		_ = p.conn.Emit(ObjectPath, propIface+".PropertiesChanged", playIface, changed, []string{})
	}
	if s.Seeked {
		_ = p.conn.Emit(ObjectPath, playIface+".Seeked", at)
	}
}

type root struct{ p *Player }

func (r root) Raise() *dbus.Error { r.p.send("raise", nil); return nil }
func (r root) Quit() *dbus.Error  { r.p.send("quit", nil); return nil }

type player struct{ p *Player }

func (l player) Next() *dbus.Error      { l.p.send("next", nil); return nil }
func (l player) Previous() *dbus.Error  { l.p.send("prev", nil); return nil }
func (l player) Pause() *dbus.Error     { l.p.send("pause", nil); return nil }
func (l player) PlayPause() *dbus.Error { l.p.send("toggle", nil); return nil }
func (l player) Stop() *dbus.Error      { l.p.send("stop", nil); return nil }
func (l player) Play() *dbus.Error      { l.p.send("play", nil); return nil }

func (l player) OpenUri(uri string) *dbus.Error {
	l.p.send("open", uri)
	return nil
}

func (l player) SeekBy(offset int64) *dbus.Error {
	l.p.mu.Lock()
	to, length, can := l.p.position()+offset/1000, l.p.s.Length, l.p.s.Seekable
	l.p.mu.Unlock()
	switch {
	case !can:
	case length > 0 && to >= length:
		l.p.send("next", nil)
	default:
		l.p.send("seek", max(0, to))
	}
	return nil
}

func (l player) SetPosition(track dbus.ObjectPath, at int64) *dbus.Error {
	l.p.mu.Lock()
	ok := track == l.p.trackID() && l.p.s.Seekable && at >= 0 && at/1000 <= l.p.s.Length
	l.p.mu.Unlock()
	if ok {
		l.p.send("seek", at/1000)
	}
	return nil
}

type properties struct{ p *Player }

func (o properties) Get(iface, name string) (dbus.Variant, *dbus.Error) {
	o.p.mu.Lock()
	defer o.p.mu.Unlock()
	v, ok := o.p.props(iface)[name]
	if !ok {
		return dbus.Variant{}, dbus.NewError("org.freedesktop.DBus.Error.UnknownProperty", []any{iface + "." + name})
	}
	return v, nil
}

func (o properties) GetAll(iface string) (map[string]dbus.Variant, *dbus.Error) {
	o.p.mu.Lock()
	defer o.p.mu.Unlock()
	if m := o.p.props(iface); m != nil {
		return m, nil
	}
	return map[string]dbus.Variant{}, nil
}

func (o properties) Set(iface, name string, value dbus.Variant) *dbus.Error {
	if iface == playIface {
		switch v := value.Value().(type) {
		case float64:
			if name == "Volume" {
				o.p.send("volume", min(1, max(0, v)))
				return nil
			}
			if name == "Rate" {
				if v == 0 {
					o.p.send("pause", nil)
				} else if v > 0 {
					o.p.send("rate", v)
				}
				return nil
			}
		case string:
			for own, theirs := range loops {
				if name == "LoopStatus" && v == theirs {
					o.p.send("loop", own)
					return nil
				}
			}
		}
	}
	return dbus.NewError("org.freedesktop.DBus.Error.PropertyReadOnly", []any{iface + "." + name})
}

var busNames = map[string]string{"SeekBy": "Seek"}

func (p *Player) node() *introspect.Node {
	calls := introspect.Methods(player{p})
	for i := range calls {
		if n := busNames[calls[i].Name]; n != "" {
			calls[i].Name = n
		}
	}
	describe := func(iface string, writable map[string]bool) []introspect.Property {
		out := []introspect.Property{}
		p.mu.Lock()
		defer p.mu.Unlock()
		for k, v := range p.props(iface) {
			access := "read"
			if writable[k] {
				access = "readwrite"
			}
			out = append(out, introspect.Property{Name: k, Type: v.Signature().String(), Access: access})
		}
		return out
	}
	return &introspect.Node{Name: string(ObjectPath), Interfaces: []introspect.Interface{
		introspect.IntrospectData,
		{Name: propIface, Methods: introspect.Methods(properties{p}), Signals: []introspect.Signal{{Name: "PropertiesChanged", Args: []introspect.Arg{{Name: "interface", Type: "s"}, {Name: "changed", Type: "a{sv}"}, {Name: "invalidated", Type: "as"}}}}},
		{Name: rootIface, Methods: introspect.Methods(root{p}), Properties: describe(rootIface, nil)},
		{Name: playIface, Methods: calls, Properties: describe(playIface, map[string]bool{"Volume": true, "Rate": true, "LoopStatus": true}), Signals: []introspect.Signal{{Name: "Seeked", Args: []introspect.Arg{{Name: "Position", Type: "x"}}}}},
	}}
}

func Serve(conn *dbus.Conn, name string, in io.Reader, out io.Writer) error {
	p := New(conn, out)
	for iface, v := range map[string]any{rootIface: root{p}, playIface: player{p}, propIface: properties{p}, "org.freedesktop.DBus.Introspectable": introspect.NewIntrospectable(p.node())} {
		if err := conn.ExportWithMap(v, busNames, ObjectPath, iface); err != nil {
			return err
		}
	}
	got, err := conn.RequestName(Prefix+name, dbus.NameFlagDoNotQueue)
	if err != nil {
		return err
	}
	if got != dbus.RequestNameReplyPrimaryOwner {
		return fmt.Errorf("%s is taken", Prefix+name)
	}
	lines := bufio.NewScanner(in)
	lines.Buffer(make([]byte, 0, 4096), maxLine)
	for lines.Scan() {
		var s State
		if json.Unmarshal(lines.Bytes(), &s) == nil {
			p.Update(s)
		}
	}
	return lines.Err()
}
