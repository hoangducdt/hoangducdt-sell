package torrent

import (
	"bufio"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"sell-get/internal/fetch"
)

type swarm struct {
	Port    int               `json:"port"`
	Torrent string            `json:"torrent"`
	V1      string            `json:"v1"`
	Files   map[string]string `json:"files"`
}

func needLibtorrent(t *testing.T) {
	t.Helper()
	if exec.Command("python3", "-I", "-c", "import libtorrent").Run() != nil {
		if os.Getenv("SELL_NEED_LIBTORRENT") != "" {
			t.Fatal("python3 cannot import libtorrent")
		}
		t.Skip("libtorrent-rasterbar is not installed")
	}
}

func seed(t *testing.T, rate, big int) swarm {
	t.Helper()
	cmd := exec.Command("python3", "-I", "testdata/seed.py", t.TempDir(), strconv.Itoa(rate), strconv.Itoa(big))
	in, _ := cmd.StdinPipe()
	out, _ := cmd.StdoutPipe()
	cmd.Stderr = os.Stderr
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { in.Close(); _ = cmd.Wait() })
	var s swarm
	line, err := bufio.NewReader(out).ReadBytes('\n')
	if err != nil || json.Unmarshal(line, &s) != nil {
		t.Fatalf("seeder: %v %s", err, line)
	}
	return s
}

func engine(t *testing.T) *Engine {
	e := NewEngine(t.TempDir())
	e.env = []string{"SELL_TORRENT_LISTEN=127.0.0.1:0"}
	t.Cleanup(e.Close)
	return e
}

func job(link, dir string) fetch.File {
	return fetch.File{URL: link, Dir: dir, Size: -1, Torrent: &fetch.Torrent{Key: 7}}
}

func waitFor(t *testing.T, what string, ok func() bool) {
	t.Helper()
	deadline := time.Now().Add(60 * time.Second)
	for !ok() {
		if time.Now().After(deadline) {
			t.Fatal("timed out waiting for " + what)
		}
		time.Sleep(50 * time.Millisecond)
	}
}

func sameFiles(t *testing.T, dir string, files map[string]string) {
	t.Helper()
	for name, want := range files {
		raw, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			t.Fatal(err)
		}
		sum := sha256.Sum256(raw)
		if hex.EncodeToString(sum[:]) != want {
			t.Fatalf("%s differs from the seed", name)
		}
	}
}

func run(task *Task) (context.CancelFunc, chan error) {
	ctx, stop := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- task.Run(ctx) }()
	return stop, done
}

func TestMagnetResumesAfterTheEngineIsKilledAndEndsWithTheSeedsBytes(t *testing.T) {
	needLibtorrent(t)
	s := seed(t, 4<<20, 48<<20)
	e := engine(t)
	dir := t.TempDir()
	link := "magnet:?xt=urn:btih:" + s.V1 + "&x.pe=127.0.0.1:" + strconv.Itoa(s.Port)
	task := NewTask(job(link, dir), e, Settings{MetaTimeout: 30, KeepTorrent: true}, nil)
	task.saveEvery = 500 * time.Millisecond
	stop, done := run(task)
	waitFor(t, "a first megabyte", func() bool { return task.File().Got() >= 1<<20 })
	waitFor(t, "details while downloading", func() bool {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		r, err := task.Detail(ctx)
		if err != nil {
			t.Fatal(err)
		}
		return len(r.Peers) == 1 && r.Peers[0].Seed && r.Health.Seeds == 1 && r.Health.Down >= 1<<20 && r.Health.Copies >= 1
	})
	waitFor(t, "resume data written while downloading", func() bool {
		_, err := os.Stat(filepath.Join(e.Dir(), "7.resume"))
		return err == nil
	})
	e.mu.Lock()
	_ = e.cmd.Process.Kill()
	e.mu.Unlock()
	var tr *fetch.Trouble
	if err := <-done; !errors.As(err, &tr) || tr.Code != fetch.Network {
		t.Fatalf("killed engine gave %v", err)
	}
	stop()
	f := task.File()
	if f.Name != "gói" || f.Size != 49<<20+7 || f.Torrent.V1 != s.V1 || len(f.Torrent.Want) != 3 || f.Torrent.Finished {
		t.Fatalf("meta not kept: %+v %+v", f, f.Torrent)
	}
	again := NewTask(f, e, Settings{MetaTimeout: 30, KeepTorrent: true}, nil)
	stop, done = run(again)
	waitFor(t, "the end", func() bool { return again.Seeding() })
	stop()
	if err := <-done; !errors.Is(err, context.Canceled) {
		t.Fatalf("seeding stopped with %v", err)
	}
	sameFiles(t, dir, s.Files)
	made := again.File().Made
	if len(made) != 3 {
		t.Error("not every file is marked", made)
	}
	for _, m := range made {
		if st, err := os.Lstat(filepath.Join(dir, m.Name)); err != nil || !m.Same(st) {
			t.Error("the mark does not fit the finished file", m, err)
		}
	}
	if _, err := os.Stat(filepath.Join(dir, "gói.torrent")); err != nil {
		t.Fatal("magnet torrent not kept")
	}
}

func TestTorrentFileDownloadsOnlyTheChosenFiles(t *testing.T) {
	needLibtorrent(t)
	s := seed(t, 0, 3<<20)
	e := engine(t)
	dir := t.TempDir()
	f := job(s.Torrent, dir)
	f.Torrent.Pick = true
	task := NewTask(f, e, Settings{Peers: []string{"127.0.0.1:" + strconv.Itoa(s.Port)}}, nil)
	stop, done := run(task)
	waitFor(t, "metadata", func() bool { return len(task.File().Torrent.Files) == 3 })
	if tor := task.File().Torrent; tor.Comment != "ghi chú" || tor.Creator != "seed" || tor.Pieces == 0 {
		t.Fatalf("details lost: %+v", tor)
	}
	files := task.File().Torrent.Files
	want := make([]bool, len(files))
	for i, x := range files {
		want[i] = x.Path == "gói/sub/c.txt"
	}
	time.Sleep(8 * time.Second)
	if err := task.Want(want); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "the chosen file after a long wait for the choice", func() bool { return task.Seeding() })
	if task.File().Torrent.Pick {
		t.Fatal("choosing files must end the wait")
	}
	stop()
	<-done
	sameFiles(t, dir, map[string]string{"gói/sub/c.txt": s.Files["gói/sub/c.txt"]})
	if st, err := os.Stat(filepath.Join(dir, "gói/a.bin")); err == nil && st.Size() == 3<<20 {
		t.Fatal("an unchosen file was downloaded in full")
	}
}

func TestSeedingEndsAtTheTimeLimit(t *testing.T) {
	task := NewTask(job("magnet:?xt=urn:btih:00", "/x"), nil, Settings{SeedMinutes: 1}, nil)
	task.f.Size = 100
	task.f.Torrent.Finished = true
	if err, end := task.handle(Event{Ev: "stat", Stat: &Stat{Got: 100, Seeded: 59}}); end || err != nil {
		t.Fatal("ended before the limit")
	}
	if _, end := task.handle(Event{Ev: "stat", Stat: &Stat{Got: 100, Seeded: 60}}); !end {
		t.Fatal("kept seeding past the limit")
	}
	unlimited := NewTask(job("magnet:?xt=urn:btih:00", "/x"), nil, Settings{}, nil)
	unlimited.f.Torrent.Finished = true
	if _, end := unlimited.handle(Event{Ev: "stat", Stat: &Stat{Seeded: 1 << 40, Uploaded: 1 << 40}}); end {
		t.Fatal("zero limits must seed until stopped")
	}
}

func TestMissingLibtorrentIsReported(t *testing.T) {
	fake := filepath.Join(t.TempDir(), "python3")
	if err := os.WriteFile(fake, []byte("#!/bin/sh\necho \"ModuleNotFoundError: No module named 'libtorrent'\" >&2\nexit 1\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	e := NewEngine(t.TempDir())
	e.python = fake
	err := NewTask(job("magnet:?xt=urn:btih:aa", t.TempDir()), e, Settings{}, nil).Run(context.Background())
	var tr *fetch.Trouble
	if !errors.As(err, &tr) || tr.Code != Missing {
		t.Fatalf("got %v", err)
	}
}

func TestOnlyMagnetsAndLocalTorrentFilesAreSources(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "x.torrent")
	if err := os.WriteFile(file, []byte("d"), 0o600); err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct {
		in string
		ok bool
	}{
		{"magnet:?xt=urn:btih:abc", true},
		{"MAGNET:?dn=x&xt=urn:btmh:1220ab", true},
		{"magnet:?dn=x", false},
		{file, true},
		{"x.torrent", false},
		{filepath.Join(dir, "y.torrent"), false},
		{dir, false},
	} {
		if got := IsMagnet(c.in) || IsFile(c.in); got != c.ok {
			t.Errorf("%q: %v", c.in, got)
		}
	}
}

func TestAFolderOfTheSameNameIsLeftAsItWasAndTheTorrentGoesBesideIt(t *testing.T) {
	needLibtorrent(t)
	s := seed(t, 0, 1<<20)
	e := engine(t)
	dir := t.TempDir()
	mine := []byte("của người dùng\n")
	if err := os.MkdirAll(filepath.Join(dir, "gói", "sub"), 0o700); err != nil {
		t.Fatal(err)
	}
	for _, p := range []string{"gói/a.bin", "gói/sub/c.txt"} {
		if err := os.WriteFile(filepath.Join(dir, p), mine, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	f := job(s.Torrent, dir)
	f.Torrent.Pick = true
	task := NewTask(f, e, Settings{Peers: []string{"127.0.0.1:" + strconv.Itoa(s.Port)}}, nil)
	stop, done := run(task)
	waitFor(t, "metadata", func() bool { return len(task.File().Torrent.Files) == 3 })
	if err := task.Want([]bool{true, true, true}); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "the download", func() bool { return task.Seeding() })
	stop()
	<-done
	for _, p := range []string{"gói/a.bin", "gói/sub/c.txt"} {
		if raw, err := os.ReadFile(filepath.Join(dir, p)); err != nil || string(raw) != string(mine) {
			t.Fatalf("%s of the user was changed: %v %q", p, err, raw)
		}
	}
	if _, err := os.Stat(filepath.Join(dir, "gói", "sub", "b.bin")); err == nil {
		t.Fatal("a downloaded file went into the user's folder")
	}
	moved := map[string]string{}
	for p, sum := range s.Files {
		moved[strings.Replace(p, "gói/", "gói (1)/", 1)] = sum
	}
	sameFiles(t, dir, moved)
	if task.File().Name != "gói (1)" {
		t.Fatal(task.File().Name)
	}
}

func TestATorrentFileFromAWebLinkIsFetchedOnceThenDownloaded(t *testing.T) {
	needLibtorrent(t)
	s := seed(t, 0, 1<<20)
	e := engine(t)
	raw, err := os.ReadFile(s.Torrent)
	if err != nil {
		t.Fatal(err)
	}
	hits := 0
	web := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { hits++; w.Write(raw) }))
	defer web.Close()
	link := web.URL + "/phim/gói.TORRENT?x=1"
	if !IsRemote(link) || IsRemote(web.URL+"/a.iso") || IsRemote("ftp://a/b.torrent") {
		t.Fatal("IsRemote")
	}
	dir := t.TempDir()
	task := NewTask(job(link, dir), e, Settings{Peers: []string{"127.0.0.1:" + strconv.Itoa(s.Port)}}, nil)
	task.Get = func(ctx context.Context, url, path string) error { return GetTorrent(ctx, web.Client(), url, path) }
	stop, done := run(task)
	waitFor(t, "the download", func() bool { return task.Seeding() })
	stop()
	<-done
	sameFiles(t, dir, s.Files)
	again := NewTask(task.File(), e, Settings{}, nil)
	again.Get = task.Get
	stop, done = run(again)
	waitFor(t, "seeding again", func() bool { return again.Seeding() })
	stop()
	<-done
	if hits != 1 {
		t.Fatalf("fetched %d times", hits)
	}
	Drop(e.Dir(), task.File())
	if _, err := os.Stat(filepath.Join(e.Dir(), "7.torrent")); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("the fetched torrent file was left behind")
	}
}

func TestAWebTorrentFileThatIsTooBigOrMissingIsRefused(t *testing.T) {
	big := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/gone.torrent" {
			http.NotFound(w, r)
			return
		}
		w.Write(make([]byte, 64<<20+1))
	}))
	defer big.Close()
	path := filepath.Join(t.TempDir(), "x.torrent")
	for _, u := range []string{big.URL + "/big.torrent", big.URL + "/gone.torrent"} {
		if err := GetTorrent(context.Background(), big.Client(), u, path); err == nil {
			t.Fatal(u)
		}
		if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
			t.Fatal("a refused download was kept")
		}
	}
}

func socks(t *testing.T) (address string, passed func() int64) {
	t.Helper()
	l, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { l.Close() })
	var through atomic.Int64
	serve := func(c net.Conn) {
		defer c.Close()
		head := make([]byte, 2)
		if _, err := io.ReadFull(c, head); err != nil {
			return
		}
		io.CopyN(io.Discard, c, int64(head[1]))
		c.Write([]byte{5, 2})
		if _, err := io.ReadFull(c, head); err != nil {
			return
		}
		user := make([]byte, head[1])
		io.ReadFull(c, user)
		io.ReadFull(c, head[:1])
		secret := make([]byte, head[0])
		io.ReadFull(c, secret)
		if string(user) != "u" || string(secret) != "p@" {
			c.Write([]byte{1, 1})
			return
		}
		c.Write([]byte{1, 0})
		ask := make([]byte, 10)
		if _, err := io.ReadFull(c, ask); err != nil || ask[1] != 1 || ask[3] != 1 {
			return
		}
		out, err := net.Dial("tcp4", net.JoinHostPort(net.IP(ask[4:8]).String(), strconv.Itoa(int(ask[8])<<8|int(ask[9]))))
		if err != nil {
			return
		}
		defer out.Close()
		c.Write([]byte{5, 0, 0, 1, 0, 0, 0, 0, 0, 0})
		go io.Copy(out, c)
		io.Copy(c, io.TeeReader(out, counter{&through}))
	}
	go func() {
		for {
			c, err := l.Accept()
			if err != nil {
				return
			}
			go serve(c)
		}
	}()
	return l.Addr().String(), through.Load
}

type counter struct{ n *atomic.Int64 }

func (c counter) Write(p []byte) (int, error) { c.n.Add(int64(len(p))); return len(p), nil }

func TestPeersAreReachedThroughTheProxy(t *testing.T) {
	needLibtorrent(t)
	s := seed(t, 64<<20, 2<<20)
	e := engine(t)
	address, passed := socks(t)
	if err := e.Configure((Settings{NoUTP: true}).Config(0, "socks5://u:p%40@"+address)); err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	task := NewTask(job("magnet:?xt=urn:btih:"+s.V1+"&x.pe=127.0.0.1:"+strconv.Itoa(s.Port), dir), e, Settings{MetaTimeout: 30, NoUTP: true}, nil)
	stop, done := run(task)
	waitFor(t, "every byte", func() bool { return task.File().Torrent.Finished })
	sameFiles(t, dir, s.Files)
	if passed() < 3<<20 {
		t.Fatalf("only %d bytes went through the proxy", passed())
	}
	stop()
	<-done
}

func TestMarksFollowTheEngineUntilTheEndAndNotTheUser(t *testing.T) {
	dir := t.TempDir()
	write := func(name, text string) {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write("a", "part")
	write("mine", "skipped")
	f := fetch.File{Dir: dir, Torrent: &fetch.Torrent{Begun: true, Files: []Entry{{Path: "a"}, {Path: "mine"}, {Path: "none"}}, Want: []bool{true, false, true}}}
	mark(&f, growing)
	if len(f.Made) != 1 || f.Made[0].Name != "a" {
		t.Fatal(f.Made)
	}
	write("a", "whole")
	first := f.Made[0]
	if mark(&f, growing); f.Made[0] != first {
		t.Error("a known file was looked at again")
	}
	if mark(&f, halted); f.Made[0] != fetch.Mark(dir, "a") {
		t.Fatal("an unfinished file was not marked again")
	}
	write("b", "personal")
	if err := os.Rename(filepath.Join(dir, "b"), filepath.Join(dir, "a")); err != nil {
		t.Fatal(err)
	}
	before := f.Made[0]
	if mark(&f, halted); f.Made[0] != before {
		t.Error("a file put in place of an unfinished one was marked")
	}
}

func TestAFileEditedInPlaceWhileSeedingKeepsItsOldMark(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "a")
	if err := os.WriteFile(path, []byte("whole"), 0o600); err != nil {
		t.Fatal(err)
	}
	f := fetch.File{Dir: dir, Size: 5, Torrent: &fetch.Torrent{Key: 1, Begun: true, Files: []Entry{{Path: "a"}}, Want: []bool{true}}}
	task := NewTask(f, nil, Settings{}, nil)
	task.send = func(map[string]any) error { return nil }
	task.handle(Event{Ev: "finished"})
	if err := os.WriteFile(path, []byte("mine!"), 0o600); err != nil {
		t.Fatal(err)
	}
	later := time.Now().Add(time.Hour)
	if err := os.Chtimes(path, later, later); err != nil {
		t.Fatal(err)
	}
	ready := make(chan struct{}, 1)
	ready <- struct{}{}
	task.unload(ready, func() []Event { return []Event{{Ev: "unloaded"}} })
	st, err := os.Lstat(path)
	if made := task.File().Made; err != nil || len(made) != 1 || made[0].Same(st) {
		t.Error("the edit was taken for the work of the engine", made, err)
	}
}

func TestAFilePutThereWhileChoosingIsNeverTakenOrOverwritten(t *testing.T) {
	dir := t.TempDir()
	put := func(name string) {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("personal"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	halt := func(task *Task) {
		ready := make(chan struct{}, 1)
		ready <- struct{}{}
		task.unload(ready, func() []Event { return []Event{{Ev: "unloaded"}} })
	}
	var orders []map[string]any
	begin := func(f fetch.File) *Task {
		task := NewTask(f, nil, Settings{}, nil)
		task.send = func(o map[string]any) error {
			if o["op"] == "start" {
				orders = append(orders, o)
			}
			return nil
		}
		if err, _ := task.meta(Meta{Name: "one.iso", Files: []Entry{{Path: "one.iso", Size: 8}}}); err != nil {
			t.Fatal(err)
		}
		return task
	}
	task := begin(fetch.File{Dir: dir, Torrent: &fetch.Torrent{Key: 1, Pick: true}})
	put("one.iso")
	task.record(Stat{})
	halt(task)
	f := task.File()
	if len(f.Made) != 0 || len(orders) != 0 {
		t.Fatal("the file of the user was marked", f.Made, orders)
	}
	again := begin(f)
	if err := again.Want([]bool{true}); err != nil {
		t.Fatal(err)
	}
	f = again.File()
	if f.Name != "one (1).iso" || f.Torrent.Files[0].Path != "one (1).iso" || len(orders) != 1 || orders[0]["rename"].(map[string]string)["0"] != "one (1).iso" {
		t.Fatal("the download would go over the file of the user", f.Name, orders)
	}
	put("one (1).iso")
	halt(again)
	begin(again.File())
	if name := again.File().Name; name != "one (1).iso" || orders[1]["rename"].(map[string]string)["0"] != name {
		t.Error("a torrent already begun was moved to another name", orders[1])
	}
}

func TestAFileChosenLaterDoesNotTakeOneOfTheUserWithItsName(t *testing.T) {
	dir := t.TempDir()
	put := func(name string) {
		if err := os.WriteFile(filepath.Join(dir, "gói", name), []byte("personal"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Mkdir(filepath.Join(dir, "gói"), 0o700); err != nil {
		t.Fatal(err)
	}
	put("a")
	put("b")
	files := []Entry{{Path: "gói/a", Size: 8}, {Path: "gói/b", Size: 8}, {Path: "gói/b (1)", Size: 8}, {Path: "gói/c", Size: 8}}
	paused := fetch.File{Dir: dir, Name: "gói", Made: []fetch.Made{fetch.Mark(dir, "gói/a")},
		Torrent: &fetch.Torrent{Key: 1, Begun: true, Files: files, Want: []bool{true, false, false, false}}}
	for _, live := range []bool{true, false} {
		var order map[string]any
		f := paused
		tor := *paused.Torrent
		f.Torrent = &tor
		all := []bool{true, true, true, true}
		if !live {
			tor.Want = all
		}
		task := NewTask(f, nil, Settings{}, nil)
		task.send = func(o map[string]any) error { order = o; return nil }
		if live {
			if err := task.Want(all); err != nil {
				t.Fatal(err)
			}
		} else if err, _ := task.meta(Meta{Name: "gói", Files: files}); err != nil {
			t.Fatal(err)
		}
		task.record(Stat{})
		got := task.File()
		if got.Torrent.Files[1].Path != "gói/b (2)" || got.Torrent.Files[0].Path != "gói/a" || got.Torrent.Files[3].Path != "gói/c" || got.Name != "gói" {
			t.Error(live, got.Torrent.Files)
		}
		if renames := order["rename"].(map[string]string); len(renames) != 1 || renames["1"] != "gói/b (2)" {
			t.Error(live, renames)
		}
		if len(got.Made) != 1 || got.Made[0].Name != "gói/a" {
			t.Error(live, "the file of the user was marked", got.Made)
		}
	}
	if paused.Torrent.Files[1].Path != "gói/b" {
		t.Error("the list of another copy was changed")
	}
}

func TestAFolderThatCannotBeReadDoesNotHoldTheStart(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "gói"), nil, 0o600); err != nil {
		t.Fatal(err)
	}
	f := fetch.File{Dir: dir, Torrent: &fetch.Torrent{Files: []Entry{{Path: "gói/a"}}, Want: []bool{true}}}
	if got := strangers(&f); len(got) != 0 {
		t.Error(got)
	}
}

func TestTheEngineLeavesFilesOfTheUserAloneWhenMoreAreChosen(t *testing.T) {
	needLibtorrent(t)
	s := seed(t, 0, 3<<20)
	e := engine(t)
	dir := t.TempDir()
	peers := Settings{Peers: []string{"127.0.0.1:" + strconv.Itoa(s.Port)}}
	f := job(s.Torrent, dir)
	f.Torrent.Pick = true
	task := NewTask(f, e, peers, nil)
	stop, done := run(task)
	waitFor(t, "metadata", func() bool { return len(task.File().Torrent.Files) == 3 })
	names := []string{}
	for _, x := range task.File().Torrent.Files {
		names = append(names, x.Path)
	}
	choose := func(chosen ...string) []bool {
		want := make([]bool, len(names))
		for i, n := range names {
			want[i] = slices.Contains(chosen, n)
		}
		return want
	}
	put := func(name string) {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("personal"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	const a, b, c = "gói/a.bin", "gói/sub/b.bin", "gói/sub/c.txt"
	if err := task.Want(choose(c)); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "the first file", func() bool { return task.Seeding() })
	put(b)
	if err := task.Want(choose(c, b)); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "the second file", func() bool { return task.Seeding() })
	stop()
	<-done
	put(a)
	f = task.File()
	tor := *f.Torrent
	tor.Want, tor.Finished = choose(a, b, c), false
	f.Torrent = &tor
	again := NewTask(f, e, peers, nil)
	stop, done = run(again)
	waitFor(t, "the third file", func() bool { return again.Seeding() })
	stop()
	<-done
	for _, name := range []string{a, b} {
		if raw, err := os.ReadFile(filepath.Join(dir, name)); err != nil || string(raw) != "personal" {
			t.Error("the file of the user was moved or changed", name, len(raw), err)
		}
	}
	sameFiles(t, dir, map[string]string{"gói/a (1).bin": s.Files[a], "gói/sub/b (1).bin": s.Files[b], c: s.Files[c]})
	for _, m := range again.File().Made {
		if m.Name == a || m.Name == b {
			t.Error("the file of the user was marked", m)
		}
	}
	if _, err := os.Stat(filepath.Join(e.Dir(), "stage", "7")); err == nil {
		t.Error("an empty working folder was left behind")
	}
}

func TestAStopInTheMiddleOfARenameStillPointsAtTheDownloadFolder(t *testing.T) {
	needLibtorrent(t)
	const script = `
import importlib.util, sys
import libtorrent as lt
spec = importlib.util.spec_from_file_location("s", sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
ses = m.Session.__new__(m.Session)
ses.state_dir = sys.argv[2]
for settled in (True, False):
    job = m.Job(7, {})
    job.final, job.settled = "/final", settled
    params = lt.parse_magnet_uri("magnet:?xt=urn:btih:" + "a" * 40)
    params.save_path = ses.stage_path(job)
    ses.write_resume(job, params)
    with open(ses.resume_path(job), "rb") as f:
        print(lt.read_resume_data(f.read()).save_path)
`
	dir := t.TempDir()
	out, err := exec.Command("python3", "-I", "-B", "-c", script, "session.py", dir).CombinedOutput()
	if want := "/final\n" + filepath.Join(dir, "stage", "7") + "\n"; err != nil || string(out) != want {
		t.Error(string(out), err)
	}
}
