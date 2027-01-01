package main

import (
	"bufio"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"golang.org/x/sys/unix"
	"io"
	"io/fs"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"

	"sell-files/internal/cloud"
	"sell-files/internal/disks"
	"sell-files/internal/lan"
	"sell-files/internal/listing"
	"sell-files/internal/mpris"
	"sell-files/internal/ops"
	"sell-files/internal/paths"
	"sell-files/internal/portal"
	"sell-files/internal/show"
	"sell-files/internal/thumbs"
	"sell-files/internal/watch"

	"github.com/godbus/dbus/v5"
)

type request struct {
	ID           int      `json:"id"`
	Op           string   `json:"op"`
	Dir          string   `json:"dir"`
	Dirs         []string `json:"dirs"`
	Src          []string `json:"src"`
	Names        []string `json:"names"`
	Mimes        []string `json:"mimes"`
	Path         string   `json:"path"`
	Name         string   `json:"name"`
	Do           string   `json:"do"`
	All          bool     `json:"all"`
	Ext          string   `json:"ext"`
	Secret       string   `json:"secret"`
	Level        *int     `json:"level,omitempty"`
	EncryptNames bool     `json:"encryptNames,omitempty"`
	SplitMB      int      `json:"splitMB,omitempty"`
	Entries      []string `json:"entries,omitempty"`
	Entry        string   `json:"entry,omitempty"`
	NewName      string   `json:"newName,omitempty"`
	Note         string   `json:"note,omitempty"`
	Conflict     string   `json:"conflict,omitempty"`
	Into         string   `json:"into,omitempty"`
	Check        bool     `json:"check,omitempty"`
}

type reply map[string]any

type job struct {
	cancel context.CancelFunc
	answer chan ops.Choice
	mu     sync.Mutex
	gate   chan struct{}
}

func (j *job) pause(on bool) {
	j.mu.Lock()
	defer j.mu.Unlock()
	if on == (j.gate != nil) {
		return
	}
	if on {
		j.gate = make(chan struct{})
		return
	}
	close(j.gate)
	j.gate = nil
}

func (j *job) hold(ctx context.Context) {
	j.mu.Lock()
	gate := j.gate
	j.mu.Unlock()
	if gate == nil {
		return
	}
	select {
	case <-gate:
	case <-ctx.Done():
	}
}

func (j *job) asked(ctx context.Context, ask func()) ops.Choice {
	select {
	case <-j.answer:
	default:
	}
	ask()
	select {
	case a := <-j.answer:
		if a.Do == ops.Stop {
			j.cancel()
		}
		return a
	case <-ctx.Done():
		return ops.Choice{Do: ops.Stop}
	}
}

type work func(ctx context.Context, j *job, report func(ops.Progress)) ops.Result

type server struct {
	out   *json.Encoder
	outMu sync.Mutex

	types  func() *listing.Types
	thumbs func() *thumbs.Maker
	watch  *watch.Watcher

	mu   sync.Mutex
	jobs map[int]*job
	work sync.WaitGroup
}

func (s *server) send(r reply) {
	s.outMu.Lock()
	defer s.outMu.Unlock()
	_ = s.out.Encode(r)
}

func dataDirs() []string {
	home := os.Getenv("XDG_DATA_HOME")
	if !filepath.IsAbs(home) {
		home = filepath.Join(os.Getenv("HOME"), ".local/share")
	}
	list := os.Getenv("XDG_DATA_DIRS")
	if list == "" {
		list = "/usr/local/share:/usr/share"
	}
	out := []string{home}
	for d := range strings.SplitSeq(list, ":") {
		if filepath.IsAbs(d) {
			out = append(out, d)
		}
	}
	return out
}

func newServer(w io.Writer) *server {
	s := &server{out: json.NewEncoder(w), jobs: map[int]*job{}}
	s.out.SetEscapeHTML(false)
	s.types = sync.OnceValue(func() *listing.Types { return listing.LoadTypes(dataDirs()) })
	s.thumbs = sync.OnceValue(func() *thumbs.Maker {
		cache := os.Getenv("XDG_CACHE_HOME")
		if !filepath.IsAbs(cache) {
			cache = filepath.Join(os.Getenv("HOME"), ".cache")
		}
		return thumbs.New(cache, dataDirs(), func(p, file string) {
			r := reply{"ev": "thumb", "path": paths.Encode(p)}
			if file != "" {
				r["file"] = paths.Encode(file)
			}
			s.send(r)
		})
	})
	s.watch, _ = watch.New(func(dir string) { s.send(reply{"ev": "changed", "dir": paths.Encode(dir)}) })
	return s
}

func decodeAll(list []string) ([]string, error) {
	out := make([]string, len(list))
	for i, p := range list {
		var err error
		if out[i], err = paths.Decode(p); err != nil {
			return nil, err
		}
	}
	return out, nil
}

func cloudCode(err error) string {
	switch {
	case errors.Is(err, cloud.ErrNotCloud):
		return "notcloud"
	case errors.Is(err, cloud.ErrKept):
		return "unsent"
	}
	return ops.Code(err)
}

func (s *server) cloud(r request, src []string, path string, bad func(string)) {
	if r.Do == "status" {
		if path == "" {
			bad("name")
			return
		}
		go func() {
			mounts, _ := os.ReadFile("/proc/self/mounts")
			raw, err := cloud.Status(context.Background(), cloud.SocketPath(os.Getenv("XDG_RUNTIME_DIR"), path, string(mounts)))
			if err != nil || !json.Valid(raw) {
				raw = json.RawMessage("null")
			}
			s.send(reply{"ev": "cloudstate", "id": r.ID, "status": raw})
		}()
		return
	}
	if r.Do == "share" || r.Do == "shareEdit" || r.Do == "web" {
		if path == "" {
			bad("name")
			return
		}
		go func() {
			mounts, _ := os.ReadFile("/proc/self/mounts")
			sock := cloud.SocketPath(os.Getenv("XDG_RUNTIME_DIR"), path, string(mounts))
			url, err := cloud.Link(context.Background(), sock, r.Do, path)
			if err != nil {
				bad("nolink")
				return
			}
			s.send(reply{"ev": "link", "id": r.ID, "do": r.Do, "url": url})
		}()
		return
	}
	if len(src) == 0 || (r.Do != "pin" && r.Do != "unpin" && r.Do != "free") {
		bad("name")
		return
	}
	go func() {
		failed := []reply{}
		for i, p := range src {
			if err := cloud.Apply(p, r.Do); err != nil {
				failed = append(failed, reply{"path": r.Src[i], "name": paths.Shown(filepath.Base(p)), "code": cloudCode(err)})
			}
		}
		s.send(reply{"ev": "done", "id": r.ID, "op": "cloud", "do": r.Do, "made": []reply{}, "failed": failed, "skipped": 0, "cancelled": false})
	}()
}

func (s *server) handle(r request) {
	bad := func(code string) { s.send(reply{"ev": "error", "id": r.ID, "op": r.Op, "code": code}) }
	dirs, e1 := decodeAll(r.Dirs)
	src, e2 := decodeAll(r.Src)
	var dir, path string
	var e3, e4 error
	if r.Dir != "" {
		dir, e3 = paths.Decode(r.Dir)
	}
	if r.Path != "" {
		path, e4 = paths.Decode(r.Path)
	}
	if e1 != nil || e2 != nil || e3 != nil || e4 != nil {
		bad("name")
		return
	}
	switch r.Op {
	case "list":
		if dir == "" {
			bad("name")
			return
		}
		go func() {
			list, err := listing.Read(dir, s.types())
			var part *listing.Partial
			if err != nil && !errors.As(err, &part) {
				bad(ops.Code(err))
				return
			}
			s.send(reply{"ev": "list", "id": r.ID, "dir": paths.Encode(dir), "entries": list, "partial": part != nil})
			if cloud.OnFuse(dir) {
				s.send(reply{"ev": "marks", "id": r.ID, "dir": paths.Encode(dir), "marks": listing.Marks(list)})
			}
		}()
	case "watch":
		if s.watch != nil {
			s.watch.Set(dirs)
		}
	case "thumbs":
		items := make([]thumbs.Item, 0, len(src))
		for i, p := range src {
			if i < len(r.Mimes) {
				items = append(items, thumbs.Item{Path: p, Mime: r.Mimes[i]})
			}
		}
		go func() { s.thumbs().Want(items) }()
	case "rename", "mkdir":
		if r.Op == "rename" && path == "" || r.Op == "mkdir" && dir == "" {
			bad("name")
			return
		}
		go func() {
			var to string
			var err error
			if r.Op == "rename" {
				to, err = ops.Rename(path, r.Name)
			} else {
				to, err = ops.Mkdir(dir, r.Name)
			}
			if err != nil {
				bad(ops.Code(err))
				return
			}
			s.send(reply{"ev": "done", "id": r.ID, "op": r.Op, "made": []reply{{"from": r.Path, "to": paths.Encode(to)}}})
		}()
	case "copy", "move":
		names, ok := itemNames(src, r.Names)
		if dir == "" || len(src) == 0 || !ok {
			bad("name")
			return
		}
		s.start(r, transfer(s, r, src, dir, names), bad)
	case "pack", "extract":
		if dir == "" || len(src) == 0 {
			bad("name")
			return
		}
		if r.Op == "pack" {
			s.start(r, pack(r, src, dir), bad)
		} else {
			s.start(r, unpack(r, src, dir), bad)
		}
	case "archiveOpen", "archiveList", "archivePreview", "archiveExtractSelected", "archiveTest", "archiveAdd", "archiveDelete", "archiveRename", "archiveNote":
		s.archiveManage(r, path, dir, src, bad)
	case "lstat":
		go func() { s.send(reply{"ev": "lstat", "id": r.ID, "kinds": kinds(src)}) }()
	case "stamps":
		go func() {
			out := make([]string, len(src))
			for i, p := range src {
				out[i] = stampOf(p)
			}
			s.send(reply{"ev": "stamps", "id": r.ID, "stamps": out})
		}()
	case "cloud":
		s.cloud(r, src, path, bad)
	case "answer", "cancel", "pause", "resume":
		s.mu.Lock()
		j := s.jobs[r.ID]
		s.mu.Unlock()
		if j == nil {
			return
		}
		if r.Op == "cancel" {
			j.cancel()
			return
		}
		if r.Op != "answer" {
			j.pause(r.Op == "pause")
			return
		}
		select {
		case j.answer <- ops.Choice{Do: r.Do, All: r.All}:
		default:
		}
	default:
		bad("op")
	}
}

func linkKind(p string) string {
	fi, err := os.Stat(p)
	switch {
	case err == nil && fi.IsDir():
		return "folder"
	case err == nil, errors.Is(err, unix.ENOENT), errors.Is(err, unix.ELOOP):
		return "file"
	default:
		return "error"
	}
}

const stampMax = 200000

func stampOf(root string) string { return stampUpTo(root, stampMax) }

func stampUpTo(root string, most int) string {
	h := sha256.New()
	n := 0
	err := filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if n++; n > most {
			return errTooBig
		}
		var st unix.Stat_t
		if err := unix.Lstat(p, &st); err != nil {
			return err
		}
		rel, _ := filepath.Rel(root, p)
		if st.Mode&unix.S_IFMT == unix.S_IFDIR {
			fmt.Fprintf(h, "%s\x00%d:%d\n", rel, st.Ino, st.Mode)
			return nil
		}
		fmt.Fprintf(h, "%s\x00%d:%d:%d:%d.%d\n", rel, st.Ino, st.Mode, st.Size, st.Mtim.Sec, st.Mtim.Nsec)
		return nil
	})
	if err != nil {
		return ""
	}
	return hex.EncodeToString(h.Sum(nil))
}

var errTooBig = errors.New("too big")

func kinds(list []string) []string {
	out := make([]string, len(list))
	for i, p := range list {
		fi, err := os.Lstat(p)
		switch {
		case errors.Is(err, unix.ENOENT):
			out[i] = "none"
		case err != nil:
			out[i] = "error"
		case fi.IsDir():
			out[i] = "folder"
		case fi.Mode()&os.ModeSymlink != 0:
			out[i] = linkKind(p)
		default:
			out[i] = "file"
		}
	}
	return out
}

func itemNames(src, names []string) (map[string]string, bool) {
	if names == nil {
		return nil, true
	}
	if len(names) != len(src) {
		return nil, false
	}
	out := make(map[string]string, len(names))
	for i, n := range names {
		p, err := paths.Decode("/" + n)
		if err != nil || n == "" || strings.Contains(n, "/") || strings.Count(p, "/") != 1 || p == "/" || p == "/." || p == "/.." || p[1:] != filepath.Base(p) || strings.Contains(n, "%2F") || strings.Contains(n, "%2f") {
			return nil, false
		}
		out[src[i]] = p[1:]
	}
	return out, true
}

func transfer(s *server, r request, src []string, dir string, names map[string]string) work {
	return func(ctx context.Context, j *job, report func(ops.Progress)) ops.Result {
		run := &ops.Job{
			Names: names,
			Ask: func(ctx context.Context, c ops.Clash) ops.Choice {
				return j.asked(ctx, func() {
					s.send(reply{"ev": "clash", "id": r.ID, "from": paths.Encode(c.From), "to": paths.Encode(c.To),
						"name": paths.Shown(filepath.Base(c.To)), "folder": c.Dir, "replace": c.CanReplace,
						"oldMime": s.types().Of(filepath.Base(c.To), c.Old.Mode()), "newMime": s.types().Of(filepath.Base(c.From), c.New.Mode()),
						"oldSize": c.Old.Size(), "newSize": c.New.Size(), "oldTime": c.Old.ModTime().UnixMilli(), "newTime": c.New.ModTime().UnixMilli()})
				})
			},
			Short: func(ctx context.Context, need, free int64) bool {
				return j.asked(ctx, func() {
					s.send(reply{"ev": "short", "id": r.ID, "need": need, "free": free})
				}).Do == "go"
			},
			Check:  r.Check,
			Report: report,
		}
		if r.Op == "move" {
			return run.Move(ctx, src, dir)
		}
		return run.Copy(ctx, src, dir)
	}
}

func (s *server) start(r request, do work, bad func(string)) {
	ctx, cancel := context.WithCancel(context.Background())
	j := &job{cancel: cancel, answer: make(chan ops.Choice, 1)}
	s.mu.Lock()
	if s.jobs[r.ID] != nil {
		s.mu.Unlock()
		cancel()
		bad("id")
		return
	}
	s.jobs[r.ID] = j
	s.mu.Unlock()
	s.work.Go(func() {
		defer cancel()
		var last time.Time
		res := do(ctx, j, func(p ops.Progress) {
			j.hold(ctx)
			if time.Since(last) < 100*time.Millisecond && !p.Flushing {
				return
			}
			last = time.Now()
			s.send(reply{"ev": "progress", "id": r.ID, "bytes": p.Bytes, "allBytes": p.AllBytes,
				"files": p.Files, "allFiles": p.AllFiles, "name": paths.Shown(p.Name), "flushing": p.Flushing})
		})
		s.mu.Lock()
		delete(s.jobs, r.ID)
		s.mu.Unlock()
		made, failed := []reply{}, []reply{}
		for _, m := range res.Made {
			made = append(made, reply{"from": paths.Encode(m.From), "to": paths.Encode(m.To)})
		}
		for _, f := range res.Failed {
			failed = append(failed, reply{"path": paths.Encode(f.Path), "name": paths.Shown(filepath.Base(f.Path)), "code": f.Code})
		}
		s.send(reply{"ev": "done", "id": r.ID, "op": r.Op, "made": made, "failed": failed, "skipped": res.Skipped, "cancelled": res.Cancelled})
	})
}

func (s *server) stop() {
	s.mu.Lock()
	for _, j := range s.jobs {
		j.cancel()
	}
	s.mu.Unlock()
	s.work.Wait()
}

func (s *server) serve(in io.Reader) {
	r := bufio.NewReaderSize(in, 64<<10)
	for {
		line, err := r.ReadBytes('\n')
		if len(line) > 1 {
			var q request
			if json.Unmarshal(line, &q) == nil {
				s.handle(q)
			} else {
				s.send(reply{"ev": "error", "code": "json"})
			}
		}
		if err != nil {
			return
		}
	}
}

func portalMain(args []string, errs io.Writer) int {
	fs := flag.NewFlagSet("portal", flag.ContinueOnError)
	fs.SetOutput(errs)
	app := fs.String("app", "", "absolute path of scripts/app.sh")
	idle := fs.Duration("idle", 2*time.Minute, "leave after this long without a request")
	if fs.Parse(args) != nil || !filepath.IsAbs(*app) {
		fmt.Fprintln(errs, "usage: sell-files portal --app /abs/path/scripts/app.sh [--idle 2m]")
		return 2
	}
	conn, err := dbus.ConnectSessionBus()
	if err != nil {
		fmt.Fprintln(errs, "sell-files portal:", err)
		return 1
	}
	defer conn.Close()
	svc, err := portal.Start(conn, portal.App{Script: *app}, portal.SystemBackends, portal.App{Script: *app}, *idle)
	if err != nil {
		fmt.Fprintln(errs, "sell-files portal:", err)
		return 1
	}
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGTERM, syscall.SIGINT, syscall.SIGHUP)
	select {
	case <-svc.Done():
	case <-sig:
		svc.Stop()
	}
	return 0
}

func showMain(args []string, errs io.Writer) int {
	fs := flag.NewFlagSet("show", flag.ContinueOnError)
	fs.SetOutput(errs)
	app := fs.String("app", "", "absolute path of scripts/app.sh")
	if fs.Parse(args) != nil || !filepath.IsAbs(*app) {
		fmt.Fprintln(errs, "usage: sell-files show --app /abs/path/scripts/app.sh")
		return 2
	}
	conn, err := dbus.ConnectSessionBus()
	if err != nil {
		fmt.Fprintln(errs, "sell-files show:", err)
		return 1
	}
	defer conn.Close()
	svc, err := show.Start(conn, show.App(*app), time.Minute)
	if err != nil {
		fmt.Fprintln(errs, "sell-files show:", err)
		return 1
	}
	select {
	case <-svc.Finished():
	case <-conn.Context().Done():
	}
	return 0
}

func mprisMain(args []string, in io.Reader, out, errs io.Writer) int {
	fs := flag.NewFlagSet("mpris", flag.ContinueOnError)
	fs.SetOutput(errs)
	name := fs.String("name", "", "the end of the bus name")
	if err := fs.Parse(args); err != nil || *name == "" || fs.NArg() > 0 {
		fmt.Fprintln(errs, "usage: sell-files mpris --name NAME")
		return 2
	}
	conn, err := dbus.ConnectSessionBus()
	if err == nil {
		defer conn.Close()
		err = mpris.Serve(conn, *name, in, out)
	}
	if err != nil {
		fmt.Fprintln(errs, "sell-files mpris:", err)
		return 1
	}
	return 0
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "portal" {
		os.Exit(portalMain(os.Args[2:], os.Stderr))
	}
	if len(os.Args) > 1 && os.Args[1] == "show" {
		os.Exit(showMain(os.Args[2:], os.Stderr))
	}
	if len(os.Args) > 1 && os.Args[1] == "disks" {
		ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
		defer stop()
		go func() { <-ctx.Done(); os.Stdin.Close() }()
		if err := disks.Serve(ctx, os.Stdin, os.Stdout); err != nil && ctx.Err() == nil {
			fmt.Fprintln(os.Stderr, "sell-files disks:", err)
			os.Exit(1)
		}
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "lan" {
		ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
		defer stop()
		go func() { <-ctx.Done(); os.Stdin.Close() }()
		if err := lan.Serve(ctx, os.Stdin, os.Stdout); err != nil && ctx.Err() == nil {
			fmt.Fprintln(os.Stderr, "sell-files lan:", err)
			os.Exit(1)
		}
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "mpris" {
		os.Exit(mprisMain(os.Args[2:], os.Stdin, os.Stdout, os.Stderr))
	}
	s := newServer(os.Stdout)
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGTERM, syscall.SIGINT, syscall.SIGHUP)
	signal.Ignore(syscall.SIGPIPE)
	go func() {
		<-sig
		s.stop()
		os.Exit(0)
	}()
	s.serve(os.Stdin)
	s.stop()
}
