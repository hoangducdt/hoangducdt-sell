package lan

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

type probe struct {
	Mime    string
	Direct  bool
	Copy    bool
	Audio   bool
	Seconds float64
}

func inspect(ctx context.Context, path, kind string) (probe, error) {
	ctx, stop := context.WithTimeout(ctx, 20*time.Second)
	defer stop()
	raw, err := exec.CommandContext(ctx, "ffprobe", "-v", "error", "-show_entries", "format=format_name,duration:stream=codec_type,codec_name,pix_fmt:stream_disposition=attached_pic", "-of", "json", "file:"+path).Output()
	if err != nil {
		return probe{}, err
	}
	return judge(raw, kind, strings.ToLower(filepath.Ext(path)))
}

func judge(raw []byte, kind, ext string) (probe, error) {
	var in struct {
		Format struct {
			Name   string `json:"format_name"`
			Length string `json:"duration"`
		} `json:"format"`
		Streams []struct {
			Kind string `json:"codec_type"`
			Name string `json:"codec_name"`
			Pix  string `json:"pix_fmt"`
			Dis  struct {
				Cover int `json:"attached_pic"`
			} `json:"disposition"`
		} `json:"streams"`
	}
	if err := json.Unmarshal(raw, &in); err != nil {
		return probe{}, err
	}
	video, pix, audio := "", "", ""
	for _, s := range in.Streams {
		switch {
		case s.Kind == "video" && s.Dis.Cover == 0 && video == "":
			video, pix = s.Name, s.Pix
		case s.Kind == "audio" && audio == "":
			audio = s.Name
		}
	}
	if video == "" && audio == "" {
		return probe{}, errors.New("nothing to play in this file")
	}
	p := probe{Audio: video == ""}
	p.Seconds, _ = strconv.ParseFloat(in.Format.Length, 64)
	format := in.Format.Name
	if p.Audio {
		p.Mime = map[string]string{"mp3": "audio/mpeg", "flac": "audio/flac", "wav": "audio/wav", "ogg": "audio/ogg"}[strings.Split(format, ",")[0]]
		if strings.Contains(format, "mp4") {
			p.Mime = "audio/mp4"
		}
		p.Direct = p.Mime != "" && (audio == "mp3" || audio == "flac" || audio == "aac" || audio == "opus" || audio == "vorbis" || strings.HasPrefix(audio, "pcm_s16"))
		if !p.Direct {
			p.Mime = "audio/mpeg"
		}
		return p, nil
	}
	plain := video == "h264" && (pix == "yuv420p" || pix == "yuvj420p")
	sound := audio == "" || audio == "aac" || audio == "mp3"
	p.Copy = plain
	switch {
	case strings.Contains(format, "mp4") && plain && sound:
		p.Mime, p.Direct = "video/mp4", true
	case strings.Contains(format, "webm") && ext == ".webm" && (video == "vp8" || video == "vp9") && (audio == "" || audio == "opus" || audio == "vorbis"):
		p.Mime, p.Direct = "video/webm", kind == "chromecast"
	case kind == "renderer" && strings.Contains(format, "matroska"):
		p.Mime, p.Direct = "video/x-matroska", true
	case kind == "renderer" && format == "mpegts":
		p.Mime, p.Direct = "video/mp2t", true
	case kind == "renderer" && format == "avi":
		p.Mime, p.Direct = "video/x-msvideo", true
	}
	if !p.Direct {
		p.Mime = "video/mp4"
	}
	return p, nil
}

type host struct {
	path     string
	p        probe
	guest    netip.Addr
	cast     bool
	token    string
	fileName string
	sem      chan struct{}
	server   *http.Server
	base     string
}

func serve(path string, p probe, guest string, kind string) (*host, error) {
	guestIP, err := netip.ParseAddr(guest)
	if err != nil {
		return nil, err
	}
	probeConn, err := net.Dial("udp4", net.JoinHostPort(guest, "9"))
	if err != nil {
		return nil, err
	}
	own := probeConn.LocalAddr().(*net.UDPAddr).IP
	probeConn.Close()
	l, err := net.ListenTCP("tcp4", &net.TCPAddr{IP: own, Port: ServePort})
	if err != nil {
		if l, err = net.ListenTCP("tcp4", &net.TCPAddr{IP: own}); err != nil {
			return nil, err
		}
	}
	key := make([]byte, 16)
	_, _ = rand.Read(key)
	fileName := map[bool]string{true: filepath.Base(path), false: "sell" + map[bool]string{true: ".mp3", false: ".mp4"}[p.Audio]}[p.Direct]
	h := &host{
		path:     path,
		p:        p,
		guest:    guestIP.Unmap(),
		cast:     kind == "chromecast",
		token:    hex.EncodeToString(key),
		fileName: fileName,
		sem:      make(chan struct{}, 2),
		base:     "http://" + l.Addr().String(),
	}
	h.server = &http.Server{Handler: h, ReadHeaderTimeout: 10 * time.Second}
	go func() { _ = h.server.Serve(l) }()
	return h, nil
}

func (h *host) url(from int64) string {
	u := h.base + "/" + h.token + "/" + url.PathEscape(h.fileName)
	if !h.p.Direct && from > 0 {
		u += "?from=" + strconv.FormatInt(from, 10)
	}
	return u
}

func (h *host) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	from, _, _ := net.SplitHostPort(r.RemoteAddr)
	fromIP, err := netip.ParseAddr(from)
	expected := "/" + h.token + "/" + h.fileName
	if err != nil || fromIP.Unmap() != h.guest || subtle.ConstantTimeCompare([]byte(r.URL.Path), []byte(expected)) != 1 || (r.Method != http.MethodGet && r.Method != http.MethodHead) {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", h.p.Mime)
	if h.cast {
		w.Header().Set("Access-Control-Allow-Origin", "*")
	}
	w.Header().Set("transferMode.dlna.org", "Streaming")
	if h.p.Direct {
		f, err := os.Open(h.path)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer f.Close()
		s, err := f.Stat()
		if err != nil || !s.Mode().IsRegular() {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("contentFeatures.dlna.org", "DLNA.ORG_OP=01")
		http.ServeContent(w, r, "", s.ModTime(), f)
		return
	}
	w.Header().Set("Accept-Ranges", "none")
	if r.Method == http.MethodHead {
		return
	}
	select {
	case h.sem <- struct{}{}:
		defer func() { <-h.sem }()
	default:
		http.Error(w, "", http.StatusServiceUnavailable)
		return
	}
	at, _ := strconv.ParseInt(r.URL.Query().Get("from"), 10, 64)
	cmd := exec.CommandContext(r.Context(), "ffmpeg", h.convert(max(0, at))...)
	var errs bytes.Buffer
	cmd.Stderr = &errs
	out, err := cmd.StdoutPipe()
	if err != nil || cmd.Start() != nil {
		http.Error(w, "", http.StatusInternalServerError)
		return
	}
	_, _ = io.Copy(w, out)
	_ = cmd.Wait()
}

func (h *host) convert(at int64) []string {
	args := []string{"-hide_banner", "-v", "error", "-nostdin"}
	if at > 0 {
		args = append(args, "-ss", strconv.FormatFloat(float64(at)/1000, 'f', 3, 64))
	}
	args = append(args, "-i", "file:"+h.path)
	if h.p.Audio {
		return append(args, "-map", "0:a:0", "-vn", "-c:a", "libmp3lame", "-b:a", "256k", "-f", "mp3", "pipe:1")
	}
	args = append(args, "-map", "0:v:0", "-map", "0:a:0?", "-sn")
	if h.p.Copy {
		args = append(args, "-c:v", "copy")
	} else {
		args = append(args, "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-vf", "scale=w='min(1920,iw)':h=-2")
	}
	return append(args, "-c:a", "aac", "-ac", "2", "-b:a", "192k", "-movflags", "frag_keyframe+empty_moov+default_base_moof", "-f", "mp4", "pipe:1")
}

func (h *host) close() { _ = h.server.Close() }
