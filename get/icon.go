package main

import (
	"cmp"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"

	"sell-get/internal/queue"
	"sell-get/internal/tray"
)

const entry = "dev.hoangducdt.sell.get.desktop"

type sign struct {
	h    *hub
	t    *tray.Tray
	quit chan bool
}

func start(args ...string) {
	c := exec.Command(args[0], args[1:]...)
	c.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	c.Dir = "/"
	if err := c.Start(); err != nil {
		fmt.Fprintln(os.Stderr, "sell-get:", err)
		return
	}
	go c.Wait()
}

func entryFile() string {
	home := cmp.Or(os.Getenv("XDG_DATA_HOME"), filepath.Join(os.Getenv("HOME"), ".local/share"))
	for _, d := range append([]string{home}, strings.Split(cmp.Or(os.Getenv("XDG_DATA_DIRS"), "/usr/local/share:/usr/share"), ":")...) {
		if p := filepath.Join(d, "applications", entry); filepath.IsAbs(d) {
			if _, err := os.Stat(p); err == nil {
				return p
			}
		}
	}
	return ""
}

func (s *sign) act(what string) {
	switch what {
	case "open":
		if p := entryFile(); p != "" {
			start("gio", "launch", p)
		}
	case "folder":
		_, set := s.h.q.List()
		start("xdg-open", set.Dir)
	case "pause":
		s.h.q.PauseAll()
	case "resume":
		s.h.q.ResumeAll()
	case "quit":
		select {
		case s.quit <- true:
		default:
		}
	}
}

func size(n int64) string {
	x, unit := float64(n), 0
	units := []string{"B", "KB", "MB", "GB", "TB"}
	for x >= 1024 && unit < len(units)-1 {
		x, unit = x/1024, unit+1
	}
	if unit == 0 {
		return fmt.Sprintf("%d B", n)
	}
	return fmt.Sprintf("%.1f %s", x, units[unit])
}

func face(jobs []queue.View, words map[string]string) tray.Face {
	say := func(key, own string) string { return cmp.Or(words[key], own) }
	var count int
	var rate, got, all int64
	known, paused := true, false
	for _, j := range jobs {
		switch {
		case j.State == queue.Paused:
			paused = true
		case j.State == queue.Running && !j.Seeding:
			count, rate, got, all = count+1, rate+j.Rate, got+j.Got, all+j.Size
			known = known && j.Size > 0
		}
	}
	f := tray.Face{Title: say("name", "Tải xuống"), Tip: say("idle", "Không có lượt tải nào đang chạy")}
	if count > 0 {
		f.Tip = fmt.Sprintf("%s: %d · %s/s", say("busy", "Đang tải"), count, size(rate))
		if known {
			f.Tip += fmt.Sprintf(" · %d%%", min(100, got*100/all))
		}
	}
	f.Menu = []tray.Entry{
		{Do: "open", Label: say("open", "Mở Tải xuống")},
		{Do: "folder", Label: say("folder", "Mở thư mục tải về")},
		{},
		{Do: "pause", Label: say("pauseAll", "Tạm dừng tất cả"), Off: count == 0},
		{Do: "resume", Label: say("resumeAll", "Tiếp tục tất cả"), Off: !paused},
		{},
		{Do: "quit", Label: say("quit", "Thoát")},
	}
	return f
}

func (s *sign) keep(wanted bool) {
	if !wanted {
		s.away()
		return
	}
	jobs, _ := s.h.q.List()
	f := face(jobs, s.h.q.Words())
	if s.t == nil {
		s.t, _ = tray.Open(f, s.act)
		return
	}
	s.t.Show(f)
}

func (s *sign) held() bool { return s.t != nil && s.h.atHome() && s.t.Expected() }

func (s *sign) away() {
	if s.t != nil {
		s.t.Close()
		s.t = nil
	}
}
