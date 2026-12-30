package edonkey

import (
	"context"
	"encoding/hex"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"sell-get/internal/fetch"
)

const (
	hash = "0123456789abcdef0123456789abcdef"
	link = "ed2k://|file|m%E1%BB%99t%20hai.bin|1000|" + hash + "|/"
)

func TestOnlyWholeFileLinksAreRead(t *testing.T) {
	l, ok := Parse(link[:len(link)-1] + "h=ABCDEF|/|sources,1.2.3.4:4662|/")
	if !ok || l.Name != "một hai.bin" || l.Size != 1000 || l.Hash != hash {
		t.Fatal(l, ok)
	}
	if l.String() != "ed2k://|file|m%E1%BB%99t%20hai.bin|1000|"+strings.ToUpper(hash)+"|h=ABCDEF|/|sources,1.2.3.4:4662|/" {
		t.Fatal(l.String())
	}
	for _, bad := range []string{
		"ed2k://|server|1.2.3.4|4661|/", "ed2k://|file|..|4|" + hash + "|/", "ed2k://|file|a%0ab|4|" + hash + "|/",
		"ed2k://|file|a%2Fb|4|" + hash + "|/", "ed2k://|file|a|0|" + hash + "|/", "ed2k://|file|a|99999999999999999999|" + hash + "|/",
		"ed2k://|file|a|4|" + hash + "|h=a\nshutdown|/", "ed2k://|file|" + strings.Repeat("a", longestLink) + "|4|" + hash + "|/",
	} {
		if _, ok := Parse(bad); ok {
			t.Error(bad)
		}
	}
}

func TestTheAnswersOfTheDaemonAreRead(t *testing.T) {
	loads := parseDownloads("Succeeded! Connection established to aMule 3.2.0\n > 0123456789ABCDEF0123456789ABCDEF\tthử một.bin\n > \t [12.5%]\t   1/   3\t\t\tDownloading\t001.part.met\tAuto [Hi]\t 1.2 MiB/s\n > FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF\tx\n > \t [0.0%]\t   0/   0\t\t\tInsufficient disk space\t002.part.met\tAuto [Hi]\n")
	if p := loads[hash]; p != (Progress{Share: 0.125, Active: 1, Sources: 3, State: "Downloading"}) {
		t.Errorf("%+v", p)
	}
	if p := loads[strings.Repeat("f", 32)]; p.State != "Insufficient disk space" {
		t.Errorf("%+v", p)
	}
	finished := parseFinished(" > 0123456789ABCDEF0123456789ABCDEF\t/a/Incoming/x y.bin\n > FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF\t/a/Temp/002.part\n", "/a/Incoming")
	if len(finished) != 1 || finished[hash] != "/a/Incoming/x y.bin" {
		t.Error(finished)
	}
}

func TestTheProxyIsHandedToTheDaemonAndUDPStaysOffWithoutSocks(t *testing.T) {
	config := func(proxy string) string {
		return daemonConfig("/d", Settings{Down: 500, Up: 1024, Proxy: proxy}, [3]int{1, 2, 3}, "ab", nil)
	}
	for proxy, wanted := range map[string][]string{
		"":                           {"ProxyEnableProxy=0", "ConnectToKad=1", "MaxDownload=1\n", "MaxUpload=10\n", "ECAddress=127.0.0.1"},
		"http://u:p@proxy.test:8080": {"ProxyEnableProxy=1", "ProxyType=2", "ProxyName=proxy.test", "ProxyPort=8080", "ProxyUser=u", "ProxyPassword=p", "ConnectToKad=0", "UDPEnable=0"},
		"socks5h://[::1]":            {"ProxyType=0", "ProxyName=::1", "ProxyPort=1080", "ProxyEnablePassword=0", "ConnectToKad=1"},
	} {
		for _, line := range wanted {
			if !strings.Contains(config(proxy), line) {
				t.Errorf("%s: %s", proxy, line)
			}
		}
	}
}

func TestAListIsKeptOnlyWhenTheServerSendsOne(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/page" {
			w.Write([]byte("<html>no</html>"))
			return
		}
		w.Write([]byte("\xe0\x00\x00\x00\x00"))
	}))
	defer server.Close()
	e := NewEngine(t.TempDir())
	e.Lists = map[string]string{"server.met": server.URL + "/list", "nodes.dat": server.URL + "/page"}
	e.fetchLists(context.Background(), server.Client())
	if !fresh(filepath.Join(e.dir, "server.met")) || fresh(filepath.Join(e.dir, "nodes.dat")) {
		t.Error("lists")
	}
}

const fakeDaemon = `#!/bin/sh
echo $$ > "$2/pid"
trap 'exit 0' TERM
while :; do sleep 0.05; done
`

const fakeRemote = `#!/bin/sh
dir=$(dirname "$2")
[ -f "$dir/pid" ] || exit 0
echo "$4" >> "$dir/orders"
echo "Connection established"
case "$4" in
"add "*) : > "$dir/Temp/001.part"; printf '\0\0\0\0\0\001\043\105\147\211\253\315\357\001\043\105\147\211\253\315\357' > "$dir/Temp/001.part.met" ;;
"cancel "*) rm -f "$dir/Temp/001.part" "$dir/Temp/001.part.met" ;;
"show dl") [ ! -f "$dir/Temp/001.part" ] || printf ' > 0123456789ABCDEF0123456789ABCDEF\tx\n > \t [50.0%%]\t   1/   1\t\t\t%s\t001.part.met\tAuto\n' "$(cat "$dir/state" 2>/dev/null || echo Downloading)" ;;
"show shared") [ ! -f "$dir/Incoming/x.bin" ] || printf ' > 0123456789ABCDEF0123456789ABCDEF\t%s\n' "$dir/Incoming/x.bin" ;;
esac
`

func fake(t *testing.T) (*Engine, *Task, string) {
	t.Helper()
	bin, down := t.TempDir(), t.TempDir()
	for name, text := range map[string]string{Daemon: fakeDaemon, Remote: fakeRemote} {
		if err := os.WriteFile(filepath.Join(bin, name), []byte(text), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	t.Setenv("PATH", bin+":/usr/bin:/bin")
	e := NewEngine(filepath.Join(t.TempDir(), "ed"))
	e.Lists, e.Linger = nil, 10*time.Millisecond
	t.Cleanup(e.Close)
	f := fetch.File{URL: link, Dir: down, Name: "một hai.bin", Size: 1000, Donkey: &fetch.Donkey{Hash: hash}}
	return e, NewTask(f, e, http.DefaultClient), down
}

func waitFor(t *testing.T, what string, is func() bool) {
	t.Helper()
	for end := time.Now().Add(15 * time.Second); time.Now().Before(end); time.Sleep(20 * time.Millisecond) {
		if is() {
			return
		}
	}
	t.Fatal(what)
}

func exists(path string) bool { _, err := os.Lstat(path); return err == nil }

func TestAFinishedFileMovesToItsFolderWithoutReplacingAnother(t *testing.T) {
	e, task, down := fake(t)
	if err := os.WriteFile(filepath.Join(down, "một hai.bin"), []byte("old"), 0o600); err != nil {
		t.Fatal(err)
	}
	over := make(chan error, 1)
	go func() { over <- task.Run(context.Background()) }()
	waitFor(t, "progress", func() bool { f := task.File(); return f.Got() == 500 })
	if task.Idle() || task.Live().Sources != 1 {
		t.Error(task.Live())
	}
	if err := os.WriteFile(filepath.Join(e.incoming(), "x.bin"), []byte("new"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := <-over; err != nil {
		t.Fatal(err)
	}
	f := task.File()
	raw, _ := os.ReadFile(filepath.Join(down, f.Name))
	old, _ := os.ReadFile(filepath.Join(down, "một hai.bin"))
	if f.Name != "một hai (1).bin" || string(raw) != "new" || string(old) != "old" || f.Got() != 1000 {
		t.Error(f.Name, string(raw), string(old))
	}
	if len(f.Made) != 1 || f.Made[0].Name != "một hai (1).bin" || f.Made[0].Size != 3 {
		t.Error("the placed file was not marked as the download's own:", f.Made)
	}
	waitFor(t, "the daemon rests", func() bool { return !e.running() })
}

func TestAStoppedJobIsPausedAndARemovedOneLeavesNoPart(t *testing.T) {
	e, task, _ := fake(t)
	ctx, stop := context.WithCancel(context.Background())
	over := make(chan error, 1)
	go func() { over <- task.Run(ctx) }()
	waitFor(t, "progress", func() bool { f := task.File(); return f.Got() == 500 })
	stop()
	if err := <-over; !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}
	orders, _ := os.ReadFile(filepath.Join(e.dir, "orders"))
	if !strings.Contains(string(orders), "pause "+hash) {
		t.Error(string(orders))
	}
	e.Close()
	met := filepath.Join(e.dir, "Temp", "001.part.met")
	if raw := partHash(met); raw != hash {
		t.Fatal(raw)
	}
	e.Drop(hex.EncodeToString(make([]byte, 16)))
	if !exists(met) {
		t.Fatal("another job's part was removed")
	}
	e.Drop(hash)
	if exists(met) || exists(strings.TrimSuffix(met, ".met")) {
		t.Error("the part stayed")
	}
}

func TestTroublesAreNamed(t *testing.T) {
	e, task, _ := fake(t)
	if err := os.MkdirAll(e.dir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(e.dir, "state"), []byte("Insufficient disk space"), 0o600); err != nil {
		t.Fatal(err)
	}
	var tr *fetch.Trouble
	if err := task.Run(context.Background()); !errors.As(err, &tr) || tr.Code != fetch.Space {
		t.Error(err)
	}
	t.Setenv("PATH", t.TempDir())
	if err := task.Run(context.Background()); !errors.As(err, &tr) || tr.Code != Missing {
		t.Error(err)
	}
}
