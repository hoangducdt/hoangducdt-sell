package lan

import (
	"crypto/tls"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"strconv"
	"sync"
	"time"
)

const (
	castApp    = "CC1AD845"
	nsConnect  = "urn:x-cast:com.google.cast.tp.connection"
	nsBeat     = "urn:x-cast:com.google.cast.tp.heartbeat"
	nsReceiver = "urn:x-cast:com.google.cast.receiver"
	nsMedia    = "urn:x-cast:com.google.cast.media"
	maxFrame   = 1 << 20
)

type castMessage struct{ from, to, space, body string }

func (m castMessage) bytes() []byte {
	b := []byte{8, 0}
	put := func(field byte, s string) {
		b = binary.AppendUvarint(append(b, field<<3|2), uint64(len(s)))
		b = append(b, s...)
	}
	put(2, m.from)
	put(3, m.to)
	put(4, m.space)
	b = append(b, 40, 0)
	put(6, m.body)
	return append(binary.BigEndian.AppendUint32(nil, uint32(len(b))), b...)
}

func readCast(r io.Reader) (castMessage, error) {
	var head [4]byte
	var m castMessage
	if _, err := io.ReadFull(r, head[:]); err != nil {
		return m, err
	}
	n := binary.BigEndian.Uint32(head[:])
	if n > maxFrame {
		return m, ErrAnswer
	}
	b := make([]byte, n)
	if _, err := io.ReadFull(r, b); err != nil {
		return m, err
	}
	for len(b) > 0 {
		tag, k := binary.Uvarint(b)
		if k <= 0 {
			return m, ErrAnswer
		}
		v, j := binary.Uvarint(b[k:])
		if j <= 0 {
			return m, ErrAnswer
		}
		b = b[k+j:]
		if tag&7 == 0 {
			continue
		}
		if tag&7 != 2 || v > uint64(len(b)) {
			return m, ErrAnswer
		}
		s := string(b[:v])
		b = b[v:]
		switch tag >> 3 {
		case 2:
			m.from = s
		case 3:
			m.to = s
		case 4:
			m.space = s
		case 6:
			m.body = s
		}
	}
	return m, nil
}

type castReply struct {
	Type      string          `json:"type"`
	RequestID int             `json:"requestId"`
	Reason    string          `json:"reason"`
	Status    json.RawMessage `json:"status"`
}

type caster struct {
	conn   net.Conn
	mu     sync.Mutex
	next   int
	wait   map[int]chan castReply
	route  string
	media  int
	last   Status
	lastAt time.Time
	failed error
	done   chan struct{}
}

func dialCast(d Device) (*caster, error) {
	conn, err := tls.DialWithDialer(&net.Dialer{Timeout: 8 * time.Second}, "tcp", net.JoinHostPort(d.Host, strconv.Itoa(d.Port)), &tls.Config{InsecureSkipVerify: true})
	if err != nil {
		return nil, err
	}
	c := &caster{conn: conn, wait: map[int]chan castReply{}, done: make(chan struct{}), last: Status{State: "loading"}}
	c.send("receiver-0", nsConnect, map[string]any{"type": "CONNECT"})
	go c.read()
	go c.beat()
	return c, nil
}

func (c *caster) send(to, space string, body map[string]any) {
	b, _ := json.Marshal(body)
	c.mu.Lock()
	defer c.mu.Unlock()
	_ = c.conn.SetWriteDeadline(time.Now().Add(8 * time.Second))
	_, _ = c.conn.Write(castMessage{"sender-sell", to, space, string(b)}.bytes())
}

func (c *caster) beat() {
	for {
		select {
		case <-c.done:
			return
		case <-time.After(5 * time.Second):
			c.send("receiver-0", nsBeat, map[string]any{"type": "PING"})
		}
	}
}

func (c *caster) read() {
	defer close(c.done)
	for {
		_ = c.conn.SetReadDeadline(time.Now().Add(20 * time.Second))
		m, err := readCast(c.conn)
		if err != nil {
			c.mu.Lock()
			c.failed = err
			c.mu.Unlock()
			return
		}
		var r castReply
		if json.Unmarshal([]byte(m.body), &r) != nil {
			continue
		}
		if r.Type == "PING" {
			c.send(m.from, nsBeat, map[string]any{"type": "PONG"})
			continue
		}
		c.mu.Lock()
		if r.Type == "CLOSE" && m.from == c.route {
			c.last.State = "stopped"
		}
		if r.Type == "MEDIA_STATUS" {
			c.note(r.Status)
		}
		ch := c.wait[r.RequestID]
		delete(c.wait, r.RequestID)
		c.mu.Unlock()
		if ch != nil {
			ch <- r
		}
	}
}

func (c *caster) note(raw json.RawMessage) {
	var all []struct {
		Session int     `json:"mediaSessionId"`
		State   string  `json:"playerState"`
		At      float64 `json:"currentTime"`
		Media   struct {
			Length float64 `json:"duration"`
		} `json:"media"`
	}
	if json.Unmarshal(raw, &all) != nil || len(all) == 0 {
		return
	}
	s := all[0]
	c.media, c.lastAt = s.Session, time.Now()
	c.last.State = map[string]string{"PLAYING": "playing", "PAUSED": "paused", "BUFFERING": "loading", "LOADING": "loading"}[s.State]
	if c.last.State == "" {
		c.last.State = "stopped"
	}
	c.last.Position = int64(s.At * 1000)
	if s.Media.Length > 0 {
		c.last.Length = int64(s.Media.Length * 1000)
	}
}

func (c *caster) ask(to, space string, body map[string]any, wait time.Duration) (castReply, error) {
	ch := make(chan castReply, 1)
	c.mu.Lock()
	c.next++
	id := c.next
	c.wait[id] = ch
	c.mu.Unlock()
	body["requestId"] = id
	c.send(to, space, body)
	defer func() {
		c.mu.Lock()
		delete(c.wait, id)
		c.mu.Unlock()
	}()
	select {
	case r := <-ch:
		switch r.Type {
		case "LOAD_FAILED", "LOAD_CANCELLED", "LAUNCH_ERROR", "INVALID_REQUEST", "INVALID_PLAYER_STATE":
			return r, fmt.Errorf("%w: %s %s", ErrAnswer, r.Type, r.Reason)
		}
		return r, nil
	case <-c.done:
		return castReply{}, errors.New("the device closed the connection")
	case <-time.After(wait):
		return castReply{}, errors.New("the device did not answer")
	}
}

func (c *caster) load(m Media) error {
	c.mu.Lock()
	route := c.route
	c.mu.Unlock()
	if route == "" {
		r, err := c.ask("receiver-0", nsReceiver, map[string]any{"type": "LAUNCH", "appId": castApp}, 20*time.Second)
		if err != nil {
			return err
		}
		var s struct {
			Apps []struct {
				ID    string `json:"appId"`
				Route string `json:"transportId"`
			} `json:"applications"`
		}
		_ = json.Unmarshal(r.Status, &s)
		for _, a := range s.Apps {
			if a.ID == castApp {
				c.mu.Lock()
				c.route = a.Route
				route = a.Route
				c.mu.Unlock()
			}
		}
		if route == "" {
			return ErrAnswer
		}
		c.send(route, nsConnect, map[string]any{"type": "CONNECT"})
	}
	kind := "BUFFERED"
	if m.Live {
		kind = "LIVE"
	}
	_, err := c.ask(route, nsMedia, map[string]any{"type": "LOAD", "autoplay": true, "currentTime": 0, "media": map[string]any{"contentId": m.URL, "contentType": m.Mime, "streamType": kind, "metadata": map[string]any{"metadataType": 0, "title": m.Title}}}, 30*time.Second)
	return err
}

func (c *caster) do(what string, to float64) error {
	c.mu.Lock()
	media, route := c.media, c.route
	c.mu.Unlock()
	body := map[string]any{"mediaSessionId": media}
	switch what {
	case "pause", "play", "stop":
		body["type"] = map[string]string{"pause": "PAUSE", "play": "PLAY", "stop": "STOP"}[what]
	case "seek":
		body["type"], body["currentTime"] = "SEEK", to/1000
	case "volume":
		_, err := c.ask("receiver-0", nsReceiver, map[string]any{"type": "SET_VOLUME", "volume": map[string]any{"level": min(1, max(0, to))}}, 10*time.Second)
		return err
	default:
		return nil
	}
	_, err := c.ask(route, nsMedia, body, 10*time.Second)
	return err
}

func (c *caster) status() (Status, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.failed != nil {
		return Status{}, c.failed
	}
	s := c.last
	if s.State == "playing" {
		s.Position += time.Since(c.lastAt).Milliseconds()
		if s.Length > 0 {
			s.Position = min(s.Position, s.Length)
		}
	}
	return s, nil
}

func (c *caster) close() {
	c.mu.Lock()
	route := c.route
	c.mu.Unlock()
	if route != "" {
		_, _ = c.ask("receiver-0", nsReceiver, map[string]any{"type": "STOP"}, 2*time.Second)
	}
	c.conn.Close()
}
