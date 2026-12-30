package queue

import (
	"bufio"
	"bytes"
	"fmt"
	"io"
	"math/rand"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"sell-get/internal/fetch"
	"strconv"
	"strings"
	"sync"
	"testing"
)

func TestProxyAndSortedFolder(t *testing.T) {
	proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Host != "source.invalid" {
			t.Errorf("unexpected proxy destination %v", r.URL)
		}
		w.Header().Set("Content-Disposition", `attachment; filename="book.pdf"`)
		io.WriteString(w, "book")
	}))
	defer proxy.Close()
	dir := t.TempDir()
	q := open(t, filepath.Join(t.TempDir(), "jobs.json"), dir)
	defer q.Close()
	q.Set(func(s *Settings) { s.Proxy = proxy.URL; s.Classify = true })
	id, err := q.Add("http://source.invalid/download", "", "", "")
	if err != nil {
		t.Fatal(err)
	}
	until(t, "complete via proxy", func() bool { return state(q, id) == Done })
	raw, err := os.ReadFile(filepath.Join(dir, "Documents", "book.pdf"))
	if err != nil || string(raw) != "book" {
		t.Fatal(err, string(raw))
	}
}

type ftpServer struct {
	t       *testing.T
	control net.Listener
	body    []byte
	stamp   string
	cut     int
	mu      sync.Mutex
	rests   []int
	logins  []string
}

func ftpServe(t *testing.T, body []byte, cut int) *ftpServer {
	t.Helper()
	if _, err := exec.LookPath("curl"); err != nil {
		t.Skip("requires curl")
	}
	control, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { control.Close() })
	s := &ftpServer{t: t, control: control, body: body, stamp: "20260102030405", cut: cut}
	go func() {
		for {
			conn, err := control.Accept()
			if err != nil {
				return
			}
			go s.talk(conn)
		}
	}()
	return s
}

func (s *ftpServer) talk(conn net.Conn) {
	defer conn.Close()
	data, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return
	}
	defer data.Close()
	say := func(text string) { fmt.Fprint(conn, text+"\r\n") }
	say("220 ready")
	user, rest := "", 0
	lines := bufio.NewScanner(conn)
	for lines.Scan() {
		word, more, _ := strings.Cut(lines.Text(), " ")
		switch word {
		case "USER":
			user = more
			say("331 password")
		case "PASS":
			s.mu.Lock()
			s.logins = append(s.logins, user+"/"+more)
			s.mu.Unlock()
			if user == "bad" {
				say("530 no")
				continue
			}
			say("230 ok")
		case "PWD":
			say(`257 "/"`)
		case "EPSV":
			say(fmt.Sprintf("229 (|||%d|)", data.Addr().(*net.TCPAddr).Port))
		case "SIZE":
			if strings.Contains(more, "gone") {
				say("550 none")
				continue
			}
			say(fmt.Sprintf("213 %d", len(s.body)))
		case "MDTM":
			if strings.Contains(more, "gone") {
				say("550 none")
				continue
			}
			s.mu.Lock()
			say("213 " + s.stamp)
			s.mu.Unlock()
		case "REST":
			rest, _ = strconv.Atoi(more)
			say("350 ok")
		case "RETR":
			s.mu.Lock()
			s.rests = append(s.rests, rest)
			cut := s.cut
			s.cut = 0
			s.mu.Unlock()
			say("150 data")
			out, err := data.Accept()
			if err != nil {
				return
			}
			if cut > 0 {
				out.Write(s.body[rest:cut])
				out.Close()
				say("426 cut")
				return
			}
			out.Write(s.body[rest:])
			out.Close()
			rest = 0
			say("226 done")
		case "QUIT":
			say("221 bye")
			return
		default:
			say("200 ok")
		}
	}
}

func TestFTPKnowsItsSizeAndGoesOnFromWhereItWasCut(t *testing.T) {
	t.Setenv("no_proxy", "*")
	body := make([]byte, 3<<20)
	rand.New(rand.NewSource(3)).Read(body)
	s := ftpServe(t, body, 1<<20)
	dir := t.TempDir()
	q := open(t, filepath.Join(t.TempDir(), "jobs.json"), dir)
	defer q.Close()
	id, err := q.Add("ftp://t%C3%B4i:m%22%5Ck@"+s.control.Addr().String()+"/a%20b.bin", "", "", "")
	if err != nil {
		t.Fatal(err)
	}
	until(t, "FTP download", func() bool { return state(q, id) == Done })
	raw, err := os.ReadFile(filepath.Join(dir, "a b.bin"))
	if err != nil || !bytes.Equal(raw, body) {
		t.Fatal(err, len(raw))
	}
	jobs, _ := q.List()
	s.mu.Lock()
	defer s.mu.Unlock()
	if jobs[0].Size != int64(len(body)) || len(s.rests) != 2 || s.rests[0] != 0 || s.rests[1] < 1<<19 {
		t.Fatalf("size %d, starts %v", jobs[0].Size, s.rests)
	}
	if strings.Contains(jobs[0].URL, "m%22") || !strings.Contains(jobs[0].URL, "@"+s.control.Addr().String()) {
		t.Fatalf("the list shows %s", jobs[0].URL)
	}
	if s.logins[0] != `tôi/m"\k` {
		t.Fatalf("logged in as %q", s.logins[0])
	}
}

func TestAFailedDownloadCanGoOnFromAnFTPLink(t *testing.T) {
	t.Setenv("no_proxy", "*")
	s := ftpServe(t, []byte("book"), 0)
	gone := httptest.NewServer(http.NotFoundHandler())
	defer gone.Close()
	dir := t.TempDir()
	q := open(t, filepath.Join(t.TempDir(), "jobs.json"), dir)
	defer q.Close()
	id, _ := q.Add(gone.URL+"/a.txt", "", "", "")
	until(t, "a failure", func() bool { return state(q, id) == Failed })
	if err := q.Relink(id, "ftp://"+s.control.Addr().String()+"/a.txt"); err != nil {
		t.Fatal(err)
	}
	if state(q, id) == Failed || state(q, id) == Paused {
		q.Restart(id)
	}
	until(t, "the file", func() bool { return state(q, id) == Done })
	if raw, _ := os.ReadFile(filepath.Join(dir, "a.txt")); string(raw) != "book" {
		t.Fatalf("%q", raw)
	}
}

func TestFTPSaysWhyItCannot(t *testing.T) {
	t.Setenv("no_proxy", "*")
	s := ftpServe(t, []byte("book"), 0)
	q := open(t, filepath.Join(t.TempDir(), "jobs.json"), t.TempDir())
	defer q.Close()
	for link, want := range map[string]string{"/gone.bin": fetch.Gone, "bad:x@/a.bin": fetch.Denied} {
		user, path, ok := strings.Cut(link, "@")
		if !ok {
			user, path = "", link
		} else {
			user += "@"
		}
		id, err := q.Add("ftp://"+user+s.control.Addr().String()+path, "", "", "")
		if err != nil {
			t.Fatal(err)
		}
		until(t, link, func() bool { return state(q, id) == Failed })
		jobs, _ := q.List()
		for _, j := range jobs {
			if j.ID == id && j.Trouble != want {
				t.Errorf("%s: %s %s", link, j.Trouble, j.Detail)
			}
		}
	}
}

func TestFTPAnEmptyFileIsAFile(t *testing.T) {
	t.Setenv("no_proxy", "*")
	s := ftpServe(t, nil, 0)
	dir := t.TempDir()
	q := open(t, filepath.Join(t.TempDir(), "jobs.json"), dir)
	defer q.Close()
	id, _ := q.Add("ftp://"+s.control.Addr().String()+"/none.txt", "", "", "")
	until(t, "an empty file", func() bool { return state(q, id) == Done })
	if st, err := os.Stat(filepath.Join(dir, "none.txt")); err != nil || st.Size() != 0 {
		t.Fatal(st, err)
	}
}

func TestLinksAndProxiesThatAreTaken(t *testing.T) {
	for link, want := range map[string]bool{"ftp://h/a": true, "ftps://u:p@h/a": true, "ftp://h/": false, "ftp://h/a%0d%0aDELE%20b": false, "ftp://u%0a:p@h/a": false, "sftp://h/a": false, "ftp:///a": false} {
		if fetch.FTP(link) != want {
			t.Errorf("%s: %v", link, !want)
		}
	}
	for link, want := range map[string]bool{"": true, "socks5://u:p@h:1080": true, "http://h:3128": true, "socks5://h/a": false, "ftp://h": false, "http://u%0a@h": false} {
		if fetch.Endpoint(link, true) != want {
			t.Errorf("%s: %v", link, !want)
		}
	}
	if fetch.Endpoint("https://u:p@h", false) || !fetch.Endpoint("https://h/x", false) {
		t.Error("mirrors")
	}
}

func TestPublicMirrors(t *testing.T) {
	for input, want := range map[string]string{
		"https://github.com/o/r/releases/download/v/a":  "https://mirror.test/https://github.com/o/r/releases/download/v/a",
		"https://huggingface.co/o/r/resolve/main/a%20b": "https://hf.test/o/r/resolve/main/a%20b",
		"https://github.com/o/r?token=a":                "", "https://github.com.evil.test/a": "", "https://user@github.com/o/r": "",
	} {
		if got := fetch.Mirror(input, "https://mirror.test", "https://hf.test"); got != want {
			t.Errorf("%s: %s", input, got)
		}
	}
}

func TestPaperNamesAndRouting(t *testing.T) {
	for _, id := range []string{"2401.01234v2", "hep-th/9901001"} {
		pdf, name := fetch.Paper("https://arxiv.org/abs/" + id)
		if pdf != "https://arxiv.org/pdf/"+id || name != strings.ReplaceAll(id, "/", "-")+".pdf" {
			t.Fatal(pdf, name)
		}
	}
	if pdf, _ := fetch.Paper("https://arxiv.org.example/abs/2401.01234"); pdf != "" {
		t.Fatal(pdf)
	}
	q, dir, _ := studio(t)
	id, err := q.Add("https://www.bilibili.com/video/BV1xx/", "", "", "")
	if err != nil {
		t.Fatal(err)
	}
	until(t, "Bilibili media", func() bool { return state(q, id) == Done })
	if !strings.HasSuffix(names(t, dir), ".mp4") {
		t.Fatal(names(t, dir))
	}
}

func TestDownloadThroughConfiguredMirrors(t *testing.T) {
	paths := make(chan string, 2)
	mirror := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		paths <- r.URL.Path
		io.WriteString(w, "mirror")
	}))
	defer mirror.Close()
	dir := t.TempDir()
	q := open(t, filepath.Join(t.TempDir(), "jobs.json"), dir)
	defer q.Close()
	q.Set(func(s *Settings) { s.GitHub = mirror.URL; s.Hugging = mirror.URL })
	q.client = mirror.Client()
	for _, c := range []struct{ link, path string }{
		{"https://github.com/org/project/releases/download/v1/app.zip", "/https://github.com/org/project/releases/download/v1/app.zip"},
		{"https://huggingface.co/org/model/resolve/main/file.txt", "/org/model/resolve/main/file.txt"},
	} {
		id, err := q.Add(c.link, "", "", "")
		if err != nil {
			t.Fatal(err)
		}
		until(t, "mirror transfer", func() bool { return state(q, id) == Done })
		if got := <-paths; got != c.path {
			t.Errorf("%s != %s", got, c.path)
		}
	}
	gone := httptest.NewServer(http.NotFoundHandler())
	defer gone.Close()
	id, _ := q.Add(gone.URL+"/b.zip", "", "", "")
	until(t, "a failure", func() bool { return state(q, id) == Failed })
	if err := q.Relink(id, "https://github.com/org/project/b.zip"); err != nil {
		t.Fatal(err)
	}
	until(t, "a relinked transfer", func() bool { return state(q, id) == Done })
	if got := <-paths; got != "/https://github.com/org/project/b.zip" {
		t.Error(got)
	}
}
