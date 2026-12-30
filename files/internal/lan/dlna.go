package lan

import (
	"bytes"
	"encoding/xml"
	"fmt"
	"io"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"time"
)

func isLoopbackHost(host string) bool {
	h := strings.ToLower(strings.TrimSpace(host))
	if h == "localhost" || strings.HasSuffix(h, ".localhost") {
		return true
	}
	ip, err := netip.ParseAddr(h)
	return err == nil && ip.Unmap().IsLoopback()
}

type Entry struct {
	ID     string `json:"id"`
	Title  string `json:"title"`
	Folder bool   `json:"folder"`
	URL    string `json:"url,omitempty"`
	Mime   string `json:"mime,omitempty"`
	Artist string `json:"artist,omitempty"`
	Length int64  `json:"length,omitempty"`
}

func escaped(s string) string {
	var b bytes.Buffer
	_ = xml.EscapeText(&b, []byte(s))
	return b.String()
}

func soap(address, service, action string, args [][2]string) (map[string]string, error) {
	urn := "urn:schemas-upnp-org:service:" + service + ":1"
	var b strings.Builder
	b.WriteString(`<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:` + action + ` xmlns:u="` + urn + `">`)
	for _, a := range args {
		b.WriteString("<" + a[0] + ">" + escaped(a[1]) + "</" + a[0] + ">")
	}
	b.WriteString("</u:" + action + "></s:Body></s:Envelope>")
	req, err := http.NewRequest(http.MethodPost, address, strings.NewReader(b.String()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", `text/xml; charset="utf-8"`)
	req.Header["SOAPACTION"] = []string{`"` + urn + "#" + action + `"`}
	res, err := client().Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	out := map[string]string{}
	dec, name := xml.NewDecoder(io.LimitReader(res.Body, maxXML)), ""
	for {
		t, err := dec.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, err
		}
		switch t := t.(type) {
		case xml.StartElement:
			name = t.Name.Local
		case xml.CharData:
			if name != "" {
				out[name] += string(t)
			}
		case xml.EndElement:
			name = ""
		}
	}
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%w: %s %s", ErrAnswer, strings.TrimSpace(out["errorCode"]), strings.TrimSpace(out["errorDescription"]))
	}
	return out, nil
}

type didl struct {
	Containers []struct {
		ID    string `xml:"id,attr"`
		Title string `xml:"title"`
	} `xml:"container"`
	Items []struct {
		ID     string `xml:"id,attr"`
		Title  string `xml:"title"`
		Artist string `xml:"artist"`
		Class  string `xml:"class"`
		Res    []struct {
			Proto    string `xml:"protocolInfo,attr"`
			Duration string `xml:"duration,attr"`
			URL      string `xml:",chardata"`
		} `xml:"res"`
	} `xml:"item"`
}

func Browse(d Device, folder string) ([]Entry, error) {
	out := []Entry{}
	for start := 0; start < 20000; {
		got, err := soap(d.Routes["ContentDirectory"], "ContentDirectory", "Browse", [][2]string{{"ObjectID", folder}, {"BrowseFlag", "BrowseDirectChildren"}, {"Filter", "*"}, {"StartingIndex", strconv.Itoa(start)}, {"RequestedCount", "500"}, {"SortCriteria", ""}})
		if err != nil {
			return nil, err
		}
		var list didl
		if err := xml.Unmarshal([]byte(got["Result"]), &list); err != nil {
			return nil, fmt.Errorf("%w: %v", ErrAnswer, err)
		}
		for _, c := range list.Containers {
			out = append(out, Entry{ID: c.ID, Title: c.Title, Folder: true})
		}
		for _, i := range list.Items {
			for _, r := range i.Res {
				u := strings.TrimSpace(r.URL)
				p, err := url.Parse(u)
				if err != nil || (p.Scheme != "http" && p.Scheme != "https" && p.Scheme != "rtsp") {
					continue
				}
				if !isLoopbackHost(d.Host) && isLoopbackHost(p.Hostname()) {
					continue
				}
				mime := ""
				if f := strings.Split(r.Proto, ":"); len(f) > 2 {
					mime = f[2]
				}
				if strings.HasPrefix(mime, "image/") {
					continue
				}
				out = append(out, Entry{ID: i.ID, Title: i.Title, Artist: i.Artist, URL: u, Mime: mime, Length: clock(r.Duration)})
				break
			}
		}
		n, _ := strconv.Atoi(strings.TrimSpace(got["NumberReturned"]))
		total, _ := strconv.Atoi(strings.TrimSpace(got["TotalMatches"]))
		start += n
		if n <= 0 || (total > 0 && start >= total) || (total == 0 && n < 500) {
			break
		}
	}
	return out, nil
}

func clock(s string) int64 {
	p := strings.Split(strings.TrimSpace(s), ":")
	if len(p) != 3 {
		return 0
	}
	h, e1 := strconv.Atoi(p[0])
	m, e2 := strconv.Atoi(p[1])
	sec, e3 := strconv.ParseFloat(p[2], 64)
	if e1 != nil || e2 != nil || e3 != nil || h < 0 || m < 0 || sec < 0 {
		return 0
	}
	return int64(h)*3600000 + int64(m)*60000 + int64(sec*1000)
}

func clockText(ms int64) string {
	s := ms / 1000
	return fmt.Sprintf("%d:%02d:%02d", s/3600, s/60%60, s%60)
}

type Status struct {
	State    string `json:"state"`
	Position int64  `json:"position"`
	Length   int64  `json:"length"`
}

type Media struct {
	URL   string
	Mime  string
	Title string
	Live  bool
}

type player interface {
	load(m Media) error
	do(what string, to float64) error
	status() (Status, error)
	close()
}

type renderer struct{ d Device }

func (r *renderer) av(action string, args ...[2]string) (map[string]string, error) {
	return soap(r.d.Routes["AVTransport"], "AVTransport", action, append([][2]string{{"InstanceID", "0"}}, args...))
}

func (r *renderer) load(m Media) error {
	class := "object.item.videoItem"
	if strings.HasPrefix(m.Mime, "audio/") {
		class = "object.item.audioItem.musicTrack"
	}
	span := "01"
	if m.Live {
		span = "00"
	}
	meta := `<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/"><item id="1" parentID="0" restricted="1"><dc:title>` + escaped(m.Title) + `</dc:title><upnp:class>` + class + `</upnp:class><res protocolInfo="http-get:*:` + escaped(m.Mime) + `:DLNA.ORG_OP=` + span + `">` + escaped(m.URL) + `</res></item></DIDL-Lite>`
	_, _ = r.av("Stop")
	if _, err := r.av("SetAVTransportURI", [2]string{"CurrentURI", m.URL}, [2]string{"CurrentURIMetaData", meta}); err != nil {
		return err
	}
	var err error
	for range 5 {
		if _, err = r.av("Play", [2]string{"Speed", "1"}); err == nil {
			return nil
		}
		time.Sleep(400 * time.Millisecond)
	}
	return err
}

func (r *renderer) do(what string, to float64) error {
	var err error
	switch what {
	case "pause":
		_, err = r.av("Pause")
	case "play":
		_, err = r.av("Play", [2]string{"Speed", "1"})
	case "stop":
		_, err = r.av("Stop")
	case "seek":
		_, err = r.av("Seek", [2]string{"Unit", "REL_TIME"}, [2]string{"Target", clockText(int64(to))})
	case "volume":
		if r.d.Routes["RenderingControl"] == "" {
			return ErrAnswer
		}
		_, err = soap(r.d.Routes["RenderingControl"], "RenderingControl", "SetVolume", [][2]string{{"InstanceID", "0"}, {"Channel", "Master"}, {"DesiredVolume", strconv.Itoa(int(min(1, max(0, to)) * 100))}})
	}
	return err
}

func (r *renderer) status() (Status, error) {
	info, err := r.av("GetTransportInfo")
	if err != nil {
		return Status{}, err
	}
	at, err := r.av("GetPositionInfo")
	if err != nil {
		return Status{}, err
	}
	state := map[string]string{"PLAYING": "playing", "PAUSED_PLAYBACK": "paused", "TRANSITIONING": "loading"}[strings.TrimSpace(info["CurrentTransportState"])]
	if state == "" {
		state = "stopped"
	}
	return Status{State: state, Position: clock(at["RelTime"]), Length: clock(at["TrackDuration"])}, nil
}

func (r *renderer) close() { _, _ = r.av("Stop") }
