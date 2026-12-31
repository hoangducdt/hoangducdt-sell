package lan

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/binary"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestLocationComesOnlyFromTheDeviceThatAnswered(t *testing.T) {
	loc := location("HTTP/1.1 200 OK\r\nST: x\r\nLOCATION: http://10.0.0.5:80/d.xml\r\n\r\n")
	if loc != "http://10.0.0.5:80/d.xml" || !ownAddress(loc, "10.0.0.5") || ownAddress(loc, "10.0.0.6") || ownAddress("file:///etc/passwd", "") {
		t.Fatal(loc)
	}
	if location("NOTIFY * HTTP/1.1\r\nLocation: http://x/\r\n\r\n") != "" {
		t.Fatal("a notice is not an answer")
	}
}

type fakeUPnP struct {
	calls  []string
	bodies []string
}

func (f *fakeUPnP) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/d.xml" {
		_, _ = io.WriteString(w, `<root xmlns="urn:schemas-upnp-org:device-1-0"><device><deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType><friendlyName>TV &amp; loa</friendlyName><UDN>uuid:tv</UDN><serviceList><service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType><controlURL>/av</controlURL></service><service><serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType><controlURL>http://192.0.2.9/evil</controlURL></service></serviceList>
<deviceList><device><deviceType>urn:schemas-upnp-org:device:MediaServer:1</deviceType><friendlyName>Kho</friendlyName><UDN>uuid:kho</UDN><serviceList><service><serviceType>urn:schemas-upnp-org:service:ContentDirectory:1</serviceType><controlURL>cd</controlURL></service></serviceList></device></deviceList></device></root>`)
		return
	}
	body, _ := io.ReadAll(r.Body)
	action := strings.Trim(r.Header.Get("SOAPACTION"), `"`)
	action = action[strings.LastIndex(action, "#")+1:]
	f.calls = append(f.calls, action)
	f.bodies = append(f.bodies, string(body))
	answer := ""
	switch action {
	case "GetTransportInfo":
		answer = "<CurrentTransportState>PLAYING</CurrentTransportState>"
	case "GetPositionInfo":
		answer = "<TrackDuration>1:02:03</TrackDuration><RelTime>0:00:05.500</RelTime>"
	case "Browse":
		if strings.Contains(string(body), "<StartingIndex>0<") {
			answer = "<Result>" + escaped(`<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/"><container id="7"><dc:title>Phim</dc:title></container><item id="8"><dc:title>Ảnh</dc:title><res protocolInfo="http-get:*:image/jpeg:*">http://h/a.jpg</res></item></DIDL-Lite>`) + "</Result><NumberReturned>2</NumberReturned><TotalMatches>4</TotalMatches>"
		} else {
			answer = "<Result>" + escaped(`<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/"><item id="9"><dc:title>Tập 1</dc:title><res protocolInfo="http-get:*:video/mp4:*" duration="0:10:00.000">http://h/1.mp4?a=1&amp;b=2</res></item><item id="10"><dc:title>Xấu</dc:title><res protocolInfo="http-get:*:video/mp4:*">file:///etc/passwd</res></item></DIDL-Lite>`) + "</Result><NumberReturned>2</NumberReturned><TotalMatches>4</TotalMatches>"
		}
	}
	_, _ = io.WriteString(w, `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><u:R xmlns:u="x">`+answer+`</u:R></s:Body></s:Envelope>`)
}

func TestUPnPDevicesAreDescribedBrowsedAndPlayed(t *testing.T) {
	f := &fakeUPnP{}
	s := httptest.NewServer(f)
	defer s.Close()
	all := describe(s.URL + "/d.xml")
	if len(all) != 2 || all[0].Name != "TV & loa" || all[0].Kind != "renderer" || all[1].Kind != "server" || all[0].Routes["RenderingControl"] != "" {
		t.Fatalf("%+v", all)
	}
	items, err := Browse(all[1], "0")
	if err != nil || len(items) != 2 || !items[0].Folder || items[1].URL != "http://h/1.mp4?a=1&b=2" || items[1].Length != 600000 {
		t.Fatalf("%+v %v", items, err)
	}
	r := &renderer{all[0]}
	if err := r.load(Media{URL: "http://me/a?x=1&y=2", Mime: "video/mp4", Title: "Phim <1>"}); err != nil {
		t.Fatal(err)
	}
	set := f.bodies[len(f.bodies)-2]
	if f.calls[len(f.calls)-1] != "Play" || !strings.Contains(set, "<CurrentURI>http://me/a?x=1&amp;y=2</CurrentURI>") || !strings.Contains(set, "Phim &amp;lt;1&amp;gt;") {
		t.Fatal(f.calls, set)
	}
	st, err := r.status()
	if err != nil || st != (Status{"playing", 5500, 3723000}) {
		t.Fatal(st, err)
	}
	_ = r.do("seek", 3723000)
	if !strings.Contains(f.bodies[len(f.bodies)-1], "<Target>1:02:03</Target>") {
		t.Fatal(f.bodies[len(f.bodies)-1])
	}
}

func TestCastAnswersReadNameAddressAndSurviveBrokenPackets(t *testing.T) {
	label := func(s string) []byte {
		b := []byte{}
		for _, l := range strings.Split(s, ".") {
			b = append(append(b, byte(len(l))), l...)
		}
		return append(b, 0)
	}
	be := binary.BigEndian
	record := func(name []byte, kind uint16, data []byte) []byte {
		b := append([]byte{}, name...)
		b = be.AppendUint16(b, kind)
		b = append(b, 0, 1, 0, 0, 0, 9)
		return append(be.AppendUint16(b, uint16(len(data))), data...)
	}
	msg := []byte{0, 0, 0x84, 0, 0, 0, 0, 2, 0, 0, 0, 0}
	at := len(msg)
	msg = append(msg, record(label("tv-1._googlecast._tcp.local"), 33, append([]byte{0, 0, 0, 0, 0x1f, 0x49}, label("tv.local")...))...)
	txt := []byte{}
	for _, s := range []string{"id=abc", "fn=Phòng khách"} {
		txt = append(append(txt, byte(len(s))), s...)
	}
	msg = append(msg, record([]byte{0xc0, byte(at)}, 16, txt)...)
	got := castAnswers(msg, "10.0.0.7")
	if len(got) != 1 || got[0].Name != "Phòng khách" || got[0].ID != "abc" || got[0].Port != 8009 || got[0].Host != "10.0.0.7" {
		t.Fatalf("%+v", got)
	}
	for n := range msg {
		castAnswers(msg[:n], "")
	}
	castAnswers([]byte{0, 0, 0x84, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0xc0, 12}, "")
}

func fakeCast(t *testing.T, loads chan map[string]any) Device {
	t.Helper()
	cert := httptest.NewTLSServer(nil)
	config := cert.TLS.Clone()
	cert.Close()
	config.NextProtos = nil
	l, err := tls.Listen("tcp", "127.0.0.1:0", config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { l.Close() })
	go func() {
		c, err := l.Accept()
		if err != nil {
			return
		}
		for {
			m, err := readCast(c)
			if err != nil {
				return
			}
			var b map[string]any
			_ = json.Unmarshal([]byte(m.body), &b)
			answer := ""
			id := "0"
			if v, ok := b["requestId"].(float64); ok {
				id = strconv.Itoa(int(v))
			}
			switch b["type"] {
			case "LAUNCH":
				answer = `{"type":"RECEIVER_STATUS","requestId":` + id + `,"status":{"applications":[{"appId":"CC1AD845","transportId":"web-1"}]}}`
			case "LOAD":
				loads <- b
				answer = `{"type":"MEDIA_STATUS","requestId":` + id + `,"status":[{"mediaSessionId":3,"playerState":"PLAYING","currentTime":2,"media":{"duration":60}}]}`
			case "PAUSE":
				loads <- b
				answer = `{"type":"MEDIA_STATUS","requestId":` + id + `,"status":[{"mediaSessionId":3,"playerState":"PAUSED","currentTime":4}]}`
			case "STOP":
				answer = `{"type":"RECEIVER_STATUS","requestId":` + id + `}`
			}
			if answer != "" {
				_, _ = c.Write(castMessage{m.to, m.from, m.space, answer}.bytes())
			}
		}
	}()
	a := l.Addr().(*net.TCPAddr)
	return Device{ID: "c", Kind: "chromecast", Host: "127.0.0.1", Port: a.Port}
}

func TestChromecastLoadsPausesAndReportsWhereItIs(t *testing.T) {
	loads := make(chan map[string]any, 4)
	c, err := dialCast(fakeCast(t, loads))
	if err != nil {
		t.Fatal(err)
	}
	defer c.close()
	if err := c.load(Media{URL: "http://me/a.mp4", Mime: "video/mp4", Title: "Phim"}); err != nil {
		t.Fatal(err)
	}
	if m := (<-loads)["media"].(map[string]any); m["contentId"] != "http://me/a.mp4" || m["streamType"] != "BUFFERED" {
		t.Fatal(m)
	}
	if st, _ := c.status(); st.State != "playing" || st.Position < 2000 || st.Length != 60000 {
		t.Fatal(st)
	}
	if err := c.do("pause", 0); err != nil {
		t.Fatal(err)
	}
	if b := <-loads; b["mediaSessionId"].(float64) != 3 {
		t.Fatal(b)
	}
	if st, _ := c.status(); st.State != "paused" || st.Position != 4000 || st.Length != 60000 {
		t.Fatal(st)
	}
}

func TestJudgeSendsAsIsOnlyWhatTheDeviceCanPlay(t *testing.T) {
	in := func(format, v, pix, a string) []byte {
		return []byte(`{"format":{"format_name":"` + format + `","duration":"12.5"},"streams":[{"codec_type":"video","codec_name":"` + v + `","pix_fmt":"` + pix + `"},{"codec_type":"audio","codec_name":"` + a + `"}]}`)
	}
	for _, c := range []struct {
		raw          []byte
		kind, ext    string
		direct, copy bool
	}{
		{in("mov,mp4,m4a", "h264", "yuv420p", "aac"), "chromecast", ".mp4", true, true},
		{in("matroska,webm", "h264", "yuv420p", "ac3"), "chromecast", ".mkv", false, true},
		{in("matroska,webm", "hevc", "yuv420p10le", "aac"), "chromecast", ".mkv", false, false},
		{in("matroska,webm", "hevc", "yuv420p10le", "aac"), "renderer", ".mkv", true, false},
		{in("matroska,webm", "vp9", "yuv420p", "opus"), "chromecast", ".webm", true, false},
	} {
		p, err := judge(c.raw, c.kind, c.ext)
		if err != nil || p.Direct != c.direct || p.Copy != c.copy || p.Seconds != 12.5 {
			t.Errorf("%s %s: %+v %v", c.raw, c.kind, p, err)
		}
	}
	if _, err := judge([]byte(`{"streams":[]}`), "renderer", ""); err == nil {
		t.Error("a file with nothing in it")
	}
}

func TestTheFileIsServedToTheDeviceOnlyUnderItsSecretName(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "phim 1.mp4")
	if err := os.WriteFile(path, []byte("0123456789"), 0o600); err != nil {
		t.Fatal(err)
	}
	h, err := serve(path, probe{Mime: "video/mp4", Direct: true}, "127.0.0.1", "renderer")
	if err != nil {
		t.Fatal(err)
	}
	defer h.close()
	req, _ := http.NewRequest("GET", h.url(0), nil)
	req.Header.Set("Range", "bytes=2-4")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(res.Body)
	if res.StatusCode != 206 || string(b) != "234" || res.Header.Get("Content-Type") != "video/mp4" {
		t.Fatal(res.Status, string(b))
	}
	u, _ := url.Parse(h.url(0))
	for _, p := range []string{"/", "/x/phim 1.mp4", "/" + h.token} {
		w := httptest.NewRecorder()
		r := httptest.NewRequest("GET", "/", nil)
		r.URL.Path, r.RemoteAddr = p, "127.0.0.1:1"
		h.ServeHTTP(w, r)
		if w.Code != 404 {
			t.Error(p, w.Code)
		}
	}
	w := httptest.NewRecorder()
	r := httptest.NewRequest("GET", "/", nil)
	r.URL.Path, r.RemoteAddr = u.Path, "10.9.9.9:1"
	h.ServeHTTP(w, r)
	if w.Code != 404 {
		t.Error("another machine got the file")
	}
}

func TestAFileTheDeviceCannotPlayIsConvertedWhileItPlays(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("no ffmpeg")
	}
	path := filepath.Join(t.TempDir(), "a.mkv")
	if out, err := exec.Command("ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=320x180:d=3", "-f", "lavfi", "-i", "sine=d=3", "-c:v", "mpeg4", "-c:a", "ac3", path).CombinedOutput(); err != nil {
		t.Fatal(string(out))
	}
	p, err := inspect(context.Background(), path, "chromecast")
	if err != nil || p.Direct || p.Copy {
		t.Fatalf("%+v %v", p, err)
	}
	h, err := serve(path, p, "127.0.0.1", "chromecast")
	if err != nil {
		t.Fatal(err)
	}
	defer h.close()
	res, err := http.Get(h.url(1000))
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(res.Body)
	made := path + ".mp4"
	_ = os.WriteFile(made, b, 0o600)
	raw, err := exec.Command("ffprobe", "-v", "error", "-show_entries", "stream=codec_name,pix_fmt", "-of", "csv=p=0", made).Output()
	if err != nil || !bytes.Contains(raw, []byte("h264,yuv420p")) || !bytes.Contains(raw, []byte("aac")) {
		t.Fatal(string(raw), err, len(b))
	}
}

func TestSessionPlaysAFileOnADeviceAndStops(t *testing.T) {
	loads := make(chan map[string]any, 4)
	d := fakeCast(t, loads)
	var out bytes.Buffer
	s := &session{out: json.NewEncoder(&out), devices: map[string]Device{"c": d}}
	s.cast(context.Background(), request{ID: "c", URL: "https://a/b.mp4", Title: "x"})
	select {
	case <-loads:
	case <-time.After(5 * time.Second):
		t.Fatal("nothing was sent")
	}
	time.Sleep(100 * time.Millisecond)
	s.end()
	s.outMu.Lock()
	defer s.outMu.Unlock()
	if !strings.Contains(out.String(), `"state":"playing"`) {
		t.Fatal(out.String())
	}
	s.outMu.Unlock()
	s.cast(context.Background(), request{ID: "c", Path: "/không/có"})
	s.outMu.Lock()
	if !strings.Contains(out.String(), `"code":"file"`) {
		t.Fatal(out.String())
	}
}

func TestSecurityGuardsL1L2L4(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "video.mp4")
	if err := os.WriteFile(path, []byte("0123456789"), 0o600); err != nil {
		t.Fatal(err)
	}
	h, err := serve(path, probe{Mime: "video/mp4", Direct: true}, "127.0.0.1", "renderer")
	if err != nil {
		t.Fatal(err)
	}
	defer h.close()

	w := httptest.NewRecorder()
	r := httptest.NewRequest("GET", "/", nil)
	r.URL.Path, r.RemoteAddr = "/"+h.token+"/other.mp4", "127.0.0.1:1"
	h.ServeHTTP(w, r)
	if w.Code != 404 {
		t.Fatalf("unexpected status for wrong filename: %d", w.Code)
	}

	w = httptest.NewRecorder()
	r = httptest.NewRequest("GET", "/", nil)
	r.URL.Path, r.RemoteAddr = "/"+h.token+"/video.mp4", "127.0.0.1:1"
	h.ServeHTTP(w, r)
	if w.Code != 200 || w.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatalf("renderer should not send wildcard CORS: code=%d cors=%q", w.Code, w.Header().Get("Access-Control-Allow-Origin"))
	}

	hLive, err := serve(path, probe{Mime: "video/mp4", Direct: false}, "127.0.0.1", "chromecast")
	if err != nil {
		t.Fatal(err)
	}
	defer hLive.close()
	hLive.sem <- struct{}{}
	hLive.sem <- struct{}{}
	w = httptest.NewRecorder()
	r = httptest.NewRequest("GET", "/", nil)
	r.URL.Path, r.RemoteAddr = "/"+hLive.token+"/sell.mp4", "127.0.0.1:1"
	hLive.ServeHTTP(w, r)
	if w.Code != http.StatusServiceUnavailable || w.Header().Get("Accept-Ranges") != "none" || w.Header().Get("Access-Control-Allow-Origin") != "*" {
		t.Fatalf("expected 503 + Accept-Ranges:none + chromecast CORS, got %d %q %q", w.Code, w.Header().Get("Accept-Ranges"), w.Header().Get("Access-Control-Allow-Origin"))
	}

	if isLanIP(net.ParseIP("127.0.0.1")) || isLanIP(net.ParseIP("8.8.8.8")) || !isLanIP(net.ParseIP("192.168.1.50")) || !isLanIP(net.ParseIP("169.254.1.2")) {
		t.Fatal("isLanIP classification wrong")
	}
	if !isLoopbackHost("127.0.0.1") || !isLoopbackHost("localhost") || !isLoopbackHost("::1") || isLoopbackHost("192.168.1.10") {
		t.Fatal("isLoopbackHost classification wrong")
	}
}
