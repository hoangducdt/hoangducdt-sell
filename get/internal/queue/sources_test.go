package queue

import (
	"bufio"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"sell-get/internal/fetch"
	"strings"
	"testing"
)

func TestProxyAndSortedFolder(t *testing.T) {
	proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Host != "source.invalid" {
			t.Errorf("unexpected proxy destination %v", r.URL)
		}
		io.WriteString(w, "book")
	}))
	defer proxy.Close()
	dir := t.TempDir()
	q := open(t, filepath.Join(t.TempDir(), "jobs.json"), dir)
	defer q.Close()
	q.Set(func(s *Settings) { s.Proxy = proxy.URL; s.Classify = true })
	id, err := q.Add("http://source.invalid/book.pdf", "", "", "")
	if err != nil {
		t.Fatal(err)
	}
	until(t, "complete via proxy", func() bool { return state(q, id) == Done })
	raw, err := os.ReadFile(filepath.Join(dir, "Documents", "book.pdf"))
	if err != nil || string(raw) != "book" {
		t.Fatal(err, string(raw))
	}
}

func TestFTPTransferWithCurl(t *testing.T) {
	if _, err := exec.LookPath("curl"); err != nil {
		t.Skip("requires curl")
	}
	t.Setenv("no_proxy", "*")
	control, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer control.Close()
	data, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer data.Close()
	go func() {
		conn, err := control.Accept()
		if err != nil {
			return
		}
		defer conn.Close()
		fmt.Fprint(conn, "220 ready\r\n")
		lines := bufio.NewScanner(conn)
		for lines.Scan() {
			cmd, _, _ := strings.Cut(lines.Text(), " ")
			switch cmd {
			case "USER":
				fmt.Fprint(conn, "331 password\r\n")
			case "PASS":
				fmt.Fprint(conn, "230 ok\r\n")
			case "PWD":
				fmt.Fprint(conn, "257 \"/\"\r\n")
			case "EPSV":
				fmt.Fprintf(conn, "229 (|||%d|)\r\n", data.Addr().(*net.TCPAddr).Port)
			case "SIZE":
				fmt.Fprint(conn, "213 4\r\n")
			case "RETR":
				fmt.Fprint(conn, "150 data\r\n")
				out, err := data.Accept()
				if err != nil {
					return
				}
				io.WriteString(out, "book")
				out.Close()
				fmt.Fprint(conn, "226 done\r\n")
			case "QUIT":
				fmt.Fprint(conn, "221 bye\r\n")
				return
			default:
				fmt.Fprint(conn, "200 ok\r\n")
			}
		}
	}()
	dir := t.TempDir()
	q := open(t, filepath.Join(t.TempDir(), "jobs.json"), dir)
	defer q.Close()
	id, err := q.Add("ftp://"+control.Addr().String()+"/book.pdf", "", "", "")
	if err != nil {
		t.Fatal(err)
	}
	until(t, "FTP download", func() bool { return state(q, id) == Done })
	raw, err := os.ReadFile(filepath.Join(dir, "book.pdf"))
	if err != nil || string(raw) != "book" {
		t.Fatal(err, string(raw))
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
