package thumbs

import (
	"context"
	"crypto/md5"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"sell-files/internal/paths"

	"golang.org/x/sys/unix"
)

const (
	size    = 256
	workers = 3
	limit   = 20 * time.Second
	young   = 2 * time.Second
	failDir = "fail/sell-files-1"
)

const blank = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="

type Item struct{ Path, Mime string }

type Maker struct {
	cache  string
	makers map[string][]string
	video  []string
	box    string
	done   func(path, file string)

	mu    sync.Mutex
	queue []Item
	busy  map[string]bool
	wake  *sync.Cond
}

func New(cache string, dirs []string, done func(path, file string)) *Maker {
	m := &Maker{cache: filepath.Join(cache, "thumbnails"), makers: loadMakers(dirs), done: done, busy: map[string]bool{}}
	m.wake = sync.NewCond(&m.mu)
	if f, err := exec.LookPath("ffmpeg"); err == nil {
		m.video = videoArgv(f)
	}
	if b, err := exec.LookPath("bwrap"); err == nil && exec.Command(b, append(boxArgs(), "--", "/usr/bin/true")...).Run() == nil {
		m.box = b
	}
	for range workers {
		go m.work()
	}
	return m
}

func (m *Maker) Want(items []Item) {
	m.mu.Lock()
	m.queue = append([]Item{}, items...)
	m.mu.Unlock()
	m.wake.Broadcast()
}

func (m *Maker) work() {
	for {
		m.mu.Lock()
		for len(m.queue) == 0 {
			m.wake.Wait()
		}
		it := m.queue[0]
		m.queue = m.queue[1:]
		if m.busy[it.Path] {
			m.mu.Unlock()
			continue
		}
		m.busy[it.Path] = true
		m.mu.Unlock()
		file := m.One(it)
		m.mu.Lock()
		delete(m.busy, it.Path)
		m.mu.Unlock()
		m.done(it.Path, file)
	}
}

func (m *Maker) One(it Item) string {
	fi, err := os.Stat(it.Path)
	if err != nil || !fi.Mode().IsRegular() || fi.Size() == 0 {
		return ""
	}
	if strings.HasPrefix(it.Path, m.cache+"/") {
		return it.Path
	}
	uri, mtime := "file://"+paths.Encode(it.Path), strconv.FormatInt(fi.ModTime().Unix(), 10)
	sum := md5.Sum([]byte(uri))
	name := hex.EncodeToString(sum[:]) + ".png"
	file, fail := filepath.Join(m.cache, "large", name), filepath.Join(m.cache, failDir, name)
	if fresh(file, uri, mtime) {
		return file
	}
	argv := m.makers[it.Mime]
	if argv == nil && strings.HasPrefix(it.Mime, "video/") {
		argv = m.video
	}
	if argv == nil || fresh(fail, uri, mtime) || time.Since(fi.ModTime()) < young && time.Since(fi.ModTime()) > -young || online(it.Path) {
		return ""
	}
	png, err := m.make(argv, it.Path)
	if err == nil {
		png, err = tagged(png, uri, mtime)
	}
	if err == nil && write(file, png) == nil {
		return file
	}
	if b, e := base64.StdEncoding.DecodeString(blank); e == nil {
		if b, e = tagged(b, uri, mtime); e == nil {
			_ = write(fail, b)
		}
	}
	return ""
}

const videoSh = `fit="scale=w=$4:h=$4:force_original_aspect_ratio=decrease"; ` +
	`"$1" -nostdin -loglevel error -y -ss 1 -i "$2" -frames:v 1 -update 1 -vf "$fit" "$3" && [ -s "$3" ] && exit 0; ` +
	`"$1" -nostdin -loglevel error -y -i "$2" -frames:v 1 -update 1 -vf "$fit" "$3" && [ -s "$3" ]`

func videoArgv(ffmpeg string) []string {
	sh, err := exec.LookPath("sh")
	if err != nil {
		return nil
	}
	return []string{sh, "-c", videoSh, "sh", ffmpeg, "%i", "%o", "%s"}
}

func fresh(file, uri, mtime string) bool {
	t, err := tags(file)
	return err == nil && t["Thumb::MTime"] == mtime && (t["Thumb::URI"] == uri || t["Thumb::URI"] == "")
}

func online(p string) bool {
	var b [16]byte
	n, err := unix.Getxattr(p, "user.sell.state", b[:])
	return err == nil && string(b[:n]) == "online"
}

func boxArgs() []string {
	a := []string{"--unshare-all", "--die-with-parent", "--new-session", "--clearenv", "--setenv", "PATH", "/usr/bin", "--setenv", "HOME", "/tmp",
		"--setenv", "LANG", "C.UTF-8", "--ro-bind", "/usr", "/usr", "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp"}
	for _, d := range []string{"/bin", "/sbin", "/lib", "/lib64"} {
		if to, err := os.Readlink(d); err == nil {
			a = append(a, "--symlink", to, d)
		} else {
			a = append(a, "--ro-bind-try", d, d)
		}
	}
	for _, d := range []string{"/etc/ld.so.cache", "/etc/fonts", "/var/cache/fontconfig", "/etc/alternatives"} {
		a = append(a, "--ro-bind-try", d, d)
	}
	return a
}

func (m *Maker) make(argv []string, p string) ([]byte, error) {
	tmp, err := os.MkdirTemp("", "sell-thumb-")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(tmp)
	ctx, cancel := context.WithTimeout(context.Background(), limit)
	defer cancel()
	out := filepath.Join(tmp, "out.png")
	var cmd *exec.Cmd
	if m.box != "" && strings.HasPrefix(argv[0], "/usr/") {
		_, ext := paths.SplitExt(filepath.Base(p))
		in := "/in/file" + ext
		args := append(boxArgs(), "--ro-bind", p, in, "--bind", tmp, "/out", "--")
		cmd = exec.CommandContext(ctx, m.box, append(args, fill(argv, in, "file://"+paths.Encode(in), "/out/out.png", size)...)...)
	} else {
		a := fill(argv, p, "file://"+paths.Encode(p), out, size)
		cmd = exec.CommandContext(ctx, a[0], a[1:]...)
	}
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	cmd.Cancel = func() error { return syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL) }
	cmd.WaitDelay = time.Second
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	_ = unix.Setpriority(unix.PRIO_PGRP, cmd.Process.Pid, 10)
	if err := cmd.Wait(); err != nil {
		return nil, fmt.Errorf("%s: %w", argv[0], err)
	}
	fi, err := os.Lstat(out)
	if err != nil || !fi.Mode().IsRegular() || fi.Size() > 16<<20 {
		return nil, errPNG
	}
	return os.ReadFile(out)
}
