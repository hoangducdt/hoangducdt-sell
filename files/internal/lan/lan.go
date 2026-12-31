package lan

import (
	"context"
	"encoding/binary"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/textproto"
	"net/url"
	"sort"
	"strings"
	"sync"
	"time"

	"golang.org/x/sys/unix"
)

const (
	SearchPort = 42611
	ServePort  = 42610
	maxXML     = 4 << 20
	castType   = "_googlecast._tcp.local."
)

type Device struct {
	ID     string            `json:"id"`
	Name   string            `json:"name"`
	Kind   string            `json:"kind"`
	Host   string            `json:"host"`
	Port   int               `json:"-"`
	Routes map[string]string `json:"-"`
}

var ErrAnswer = errors.New("the device answered with something else")

func client() *http.Client {
	return &http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
}

func Search(ctx context.Context, found func(Device)) {
	var wg sync.WaitGroup
	var mu sync.Mutex
	seen := map[string]bool{}
	tell := func(d Device) {
		mu.Lock()
		defer mu.Unlock()
		if k := d.Kind + d.ID; !seen[k] {
			seen[k] = true
			found(d)
		}
	}
	wg.Add(2)
	go func() { defer wg.Done(); searchSSDP(ctx, tell) }()
	go func() { defer wg.Done(); searchCast(ctx, tell) }()
	wg.Wait()
}

func searchSSDP(ctx context.Context, tell func(Device)) {
	conn, err := net.ListenUDP("udp4", &net.UDPAddr{Port: SearchPort})
	if err != nil {
		if conn, err = net.ListenUDP("udp4", nil); err != nil {
			return
		}
	}
	defer conn.Close()
	stop := context.AfterFunc(ctx, func() { conn.Close() })
	defer stop()
	group := &net.UDPAddr{IP: net.IPv4(239, 255, 255, 250), Port: 1900}
	go func() {
		for range 2 {
			for _, st := range []string{"urn:schemas-upnp-org:device:MediaRenderer:1", "urn:schemas-upnp-org:device:MediaServer:1"} {
				_, _ = conn.WriteToUDP([]byte("M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: "+st+"\r\n\r\n"), group)
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(700 * time.Millisecond):
			}
		}
	}()
	var wg sync.WaitGroup
	defer wg.Wait()
	asked := map[string]bool{}
	buf := make([]byte, 8192)
	for {
		n, from, err := conn.ReadFromUDP(buf)
		if err != nil {
			return
		}
		if !isLanIP(from.IP) {
			continue
		}
		loc := location(string(buf[:n]))
		if asked[loc] || !ownAddress(loc, from.IP.String()) || len(asked) >= 64 {
			continue
		}
		asked[loc] = true
		wg.Add(1)
		go func() {
			defer wg.Done()
			for _, d := range describe(loc) {
				tell(d)
			}
		}()
	}
}

func location(answer string) string {
	lines := strings.Split(strings.ReplaceAll(answer, "\r\n", "\n"), "\n")
	if !strings.HasPrefix(lines[0], "HTTP/1.1 200") {
		return ""
	}
	for _, l := range lines[1:] {
		if k, v, ok := strings.Cut(l, ":"); ok && textproto.CanonicalMIMEHeaderKey(strings.TrimSpace(k)) == "Location" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func isLanIP(ip net.IP) bool {
	return ip != nil && !ip.IsLoopback() && (ip.IsPrivate() || ip.IsLinkLocalUnicast())
}

func ownAddress(loc, ip string) bool {
	u, err := url.Parse(loc)
	return err == nil && u.Scheme == "http" && u.Hostname() == ip
}

type xmlDevice struct {
	Type     string `xml:"deviceType"`
	Name     string `xml:"friendlyName"`
	UDN      string `xml:"UDN"`
	Services []struct {
		Type    string `xml:"serviceType"`
		Control string `xml:"controlURL"`
	} `xml:"serviceList>service"`
	Devices []xmlDevice `xml:"deviceList>device"`
}

func getXML(address string, into any) error {
	res, err := client().Get(address)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("%w: %s", ErrAnswer, res.Status)
	}
	return xml.NewDecoder(io.LimitReader(res.Body, maxXML)).Decode(into)
}

func describe(loc string) []Device {
	var root struct {
		Base   string    `xml:"URLBase"`
		Device xmlDevice `xml:"device"`
	}
	if getXML(loc, &root) != nil {
		return nil
	}
	base, err := url.Parse(loc)
	if err != nil {
		return nil
	}
	host := base.Hostname()
	if b, err := url.Parse(root.Base); err == nil && root.Base != "" && b.Hostname() == host {
		base = b
	}
	out := []Device{}
	var walk func(d xmlDevice, depth int)
	walk = func(d xmlDevice, depth int) {
		kind := ""
		switch {
		case strings.Contains(d.Type, ":MediaRenderer:"):
			kind = "renderer"
		case strings.Contains(d.Type, ":MediaServer:"):
			kind = "server"
		}
		if kind != "" {
			one := Device{ID: d.UDN, Name: d.Name, Kind: kind, Host: host, Routes: map[string]string{}}
			for _, s := range d.Services {
				u, err := base.Parse(s.Control)
				if err != nil || u.Scheme != "http" || u.Hostname() != host {
					continue
				}
				for _, want := range []string{"AVTransport", "RenderingControl", "ContentDirectory"} {
					if strings.Contains(s.Type, ":"+want+":") {
						one.Routes[want] = u.String()
					}
				}
			}
			if one.Routes[map[string]string{"renderer": "AVTransport", "server": "ContentDirectory"}[kind]] != "" {
				out = append(out, one)
			}
		}
		if depth < 4 {
			for _, c := range d.Devices {
				walk(c, depth+1)
			}
		}
	}
	walk(root.Device, 0)
	return out
}

func searchCast(ctx context.Context, tell func(Device)) {
	group := &net.UDPAddr{IP: net.IPv4(224, 0, 0, 251), Port: 5353}
	var wg sync.WaitGroup
	defer wg.Wait()
	ifaces, _ := net.Interfaces()
	for _, i := range ifaces {
		if i.Flags&net.FlagUp == 0 || i.Flags&net.FlagMulticast == 0 || i.Flags&net.FlagLoopback != 0 {
			continue
		}
		conn, err := net.ListenMulticastUDP("udp4", &i, group)
		if err != nil {
			continue
		}
		if raw, err := conn.SyscallConn(); err == nil {
			_ = raw.Control(func(fd uintptr) {
				_ = unix.SetsockoptIPMreqn(int(fd), unix.IPPROTO_IP, unix.IP_MULTICAST_IF, &unix.IPMreqn{Ifindex: int32(i.Index)})
			})
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			defer conn.Close()
			stop := context.AfterFunc(ctx, func() { conn.Close() })
			defer stop()
			_, _ = conn.WriteToUDP(castQuestion(), group)
			buf := make([]byte, 9000)
			for {
				n, from, err := conn.ReadFromUDP(buf)
				if err != nil {
					return
				}
				if !isLanIP(from.IP) {
					continue
				}
				for _, d := range castAnswers(buf[:n], from.IP.String()) {
					tell(d)
				}
			}
		}()
	}
}

func castQuestion() []byte {
	q := []byte{0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0}
	for _, l := range strings.Split(strings.TrimSuffix(castType, "."), ".") {
		q = append(append(q, byte(len(l))), l...)
	}
	return append(q, 0, 0, 12, 0, 1)
}

func dnsName(msg []byte, at int) (string, int, bool) {
	out, end, jumps := "", -1, 0
	for at < len(msg) {
		n := int(msg[at])
		switch {
		case n == 0:
			if end < 0 {
				end = at + 1
			}
			return out, end, true
		case n >= 0xc0:
			if at+1 >= len(msg) || jumps > 20 {
				return "", 0, false
			}
			if end < 0 {
				end = at + 2
			}
			at = (n&0x3f)<<8 | int(msg[at+1])
			jumps++
		case n >= 64 || at+1+n > len(msg) || len(out) > 512:
			return "", 0, false
		default:
			out += string(msg[at+1:at+1+n]) + "."
			at += 1 + n
		}
	}
	return "", 0, false
}

func castAnswers(msg []byte, from string) []Device {
	if len(msg) < 12 || msg[2]&0x80 == 0 {
		return nil
	}
	be := binary.BigEndian
	at := 12
	for range be.Uint16(msg[4:]) {
		_, next, ok := dnsName(msg, at)
		if !ok {
			return nil
		}
		at = next + 4
	}
	ports, names, ids := map[string]int{}, map[string]string{}, map[string]string{}
	for range int(be.Uint16(msg[6:])) + int(be.Uint16(msg[8:])) + int(be.Uint16(msg[10:])) {
		name, next, ok := dnsName(msg, at)
		if !ok || next+10 > len(msg) {
			break
		}
		kind, size := be.Uint16(msg[next:]), int(be.Uint16(msg[next+8:]))
		data := next + 10
		if data+size > len(msg) {
			break
		}
		at = data + size
		if !strings.HasSuffix(name, "."+castType) {
			continue
		}
		switch kind {
		case 33:
			if size >= 7 {
				ports[name] = int(be.Uint16(msg[data+4:]))
			}
		case 16:
			for p := data; p < data+size; {
				n := int(msg[p])
				if p+1+n > data+size {
					break
				}
				k, v, _ := strings.Cut(string(msg[p+1:p+1+n]), "=")
				switch k {
				case "fn":
					names[name] = v
				case "id":
					ids[name] = v
				}
				p += 1 + n
			}
		}
	}
	out := []Device{}
	for name, port := range ports {
		d := Device{ID: ids[name], Name: names[name], Kind: "chromecast", Host: from, Port: port}
		if d.ID == "" {
			d.ID = name
		}
		if d.Name == "" {
			d.Name = strings.TrimSuffix(name, "."+castType)
		}
		out = append(out, d)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}
