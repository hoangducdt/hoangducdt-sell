package media

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"sell-get/internal/fetch"
)

const (
	Engine = "yt-dlp"
	mark   = "SELL\t"
	folder = ".sell-media-"
)

type Task struct {
	mu    sync.Mutex
	f     fetch.File
	limit int64
	moved func()
}

func NewTask(f fetch.File, limit int64, changed func()) *Task {
	return &Task{f: f, limit: limit, moved: changed}
}

func (t *Task) File() fetch.File {
	t.mu.Lock()
	defer t.mu.Unlock()
	f := t.f
	f.Parts = slices.Clone(t.f.Parts)
	return f
}

func (t *Task) Durable() fetch.File { return t.File() }

func (t *Task) set(change func(*fetch.File)) {
	t.mu.Lock()
	change(&t.f)
	t.mu.Unlock()
}

func cookieFile(dir string, f fetch.File) (string, error) {
	u, err := url.Parse(f.Visit.Page)
	if err != nil || u.Host == "" {
		if u, err = url.Parse(f.URL); err != nil {
			return "", err
		}
	}
	if !fetch.SameSite(u.String(), f.URL) {
		if u, err = url.Parse(f.URL); err != nil {
			return "", err
		}
	}
	list, err := http.ParseCookie(f.Visit.Cookie)
	if err != nil {
		return "", err
	}
	var text strings.Builder
	text.WriteString("# Netscape HTTP Cookie File\n")
	secure := strings.ToUpper(strconv.FormatBool(u.Scheme == "https"))
	for _, c := range list {
		fmt.Fprintf(&text, "%s\tFALSE\t/\t%s\t%d\t%s\t%s\n", u.Hostname(), secure, time.Now().Add(24*time.Hour).Unix(), c.Name, c.Value)
	}
	path := filepath.Join(dir, "cookies.txt")
	out, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return "", err
	}
	_, err = io.WriteString(out, text.String())
	return path, errors.Join(err, out.Close())
}

func picture(q int) string {
	switch {
	case q < 0:
		return "ba/b"
	case q == 0:
		return "bv*+ba/b"
	}
	return fmt.Sprintf("bv*[height<=%d]+ba/b[height<=%d]/wv*+ba/w", q, q)
}

func common(f fetch.File, dir string) ([]string, error) {
	args := []string{"--ignore-config", "--no-plugin-dirs", "--no-playlist", "--no-colors", "--no-cache-dir", "--socket-timeout", "30"}
	if f.Proxy != "" {
		args = append(args, "--proxy", f.Proxy)
	}
	if f.Visit.Agent != "" {
		args = append(args, "--user-agent", f.Visit.Agent)
	}
	if f.Visit.Page != "" {
		args = append(args, "--referer", f.Visit.Page)
	}
	if f.Visit.Cookie != "" {
		path, err := cookieFile(dir, f)
		if err != nil {
			return nil, err
		}
		args = append(args, "--cookies", path)
	}
	return args, nil
}

func (t *Task) args(f fetch.File, dir, private string) ([]string, error) {
	args, err := common(f, private)
	if err != nil {
		return nil, err
	}
	args = append(args, "--newline", "--progress", "--no-simulate", "--concurrent-fragments", "4", "--retries", "10", "--fragment-retries", "10",
		"--paths", dir, "--output", "media.%(ext)s", "--format", picture(f.Media.Quality), "--embed-metadata", "--embed-chapters",
		"--progress-template", "download:"+mark+"%(progress.downloaded_bytes)s\t%(progress.total_bytes)s\t%(progress.total_bytes_estimate)s\t%(info.format_id)s",
		"--print", "before_dl:"+mark+"title\t%(title)s", "--print", "after_move:"+mark+"file\t%(filepath)s")
	if f.Media.Quality < 0 {
		args = append(args, "--extract-audio")
	} else {
		args = append(args, "--merge-output-format", "mp4/mkv")
	}
	if len(f.Media.Subs) > 0 {
		args = append(args, "--write-subs", "--write-auto-subs", "--embed-subs", "--sub-langs", strings.Join(f.Media.Subs, ","))
	}
	if t.limit > 0 {
		args = append(args, "--limit-rate", strconv.FormatInt(t.limit, 10))
	}
	return append(args, "--", f.URL), nil
}

func command(ctx context.Context, dir string, args []string) (*exec.Cmd, error) {
	program, err := exec.LookPath(Engine)
	if err != nil {
		return nil, fetch.Fault("engine", Engine)
	}
	c := exec.CommandContext(ctx, program, args...)
	c.Dir = dir
	c.SysProcAttr = &syscall.SysProcAttr{Setpgid: true, Pdeathsig: syscall.SIGTERM}
	c.Cancel = func() error { return syscall.Kill(-c.Process.Pid, syscall.SIGTERM) }
	c.WaitDelay = 5 * time.Second
	return c, nil
}

func sorted(text string) error {
	low := strings.ToLower(text)
	has := func(words ...string) bool {
		return slices.ContainsFunc(words, func(w string) bool { return strings.Contains(low, w) })
	}
	last := strings.TrimPrefix(text[strings.LastIndex(strings.TrimSpace(text), "\n")+1:], "ERROR: ")
	switch {
	case has("no space left"):
		return fetch.Fault(fetch.Space, last)
	case has("drm"):
		return fetch.Fault("locked", last)
	case has("http error 401", "http error 403", "sign in", "log in", "login required", "cookies"):
		return fetch.Fault(fetch.Denied, last)
	case has("http error 404", "http error 410", "video unavailable", "has been removed"):
		return fetch.Fault(fetch.Gone, last)
	case has("unsupported url", "no video formats", "requested format is not available"):
		return fetch.Fault("nomedia", last)
	case has("timed out", "connection", "name resolution", "network", "http error 5", "http error 429"):
		return fetch.Passing(last)
	}
	return fetch.Fault(fetch.Status, last)
}

func (t *Task) room(f fetch.File) (string, error) {
	if f.Temp != "" {
		dir := filepath.Join(f.Dir, f.Temp)
		if st, err := os.Lstat(dir); err == nil && st.IsDir() && fetch.Inode(st) == f.Inode {
			return dir, nil
		}
	}
	dir, err := os.MkdirTemp(f.Dir, folder)
	if err != nil {
		return "", fetch.WriteFault(err)
	}
	st, err := os.Lstat(dir)
	if err != nil {
		return "", fetch.WriteFault(err)
	}
	t.set(func(f *fetch.File) { f.Temp, f.Inode = filepath.Base(dir), fetch.Inode(st) })
	t.moved()
	return dir, nil
}

type tail struct {
	mu  sync.Mutex
	raw []byte
}

func (t *tail) Write(p []byte) (int, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.raw = append(t.raw, p...)
	t.raw = t.raw[max(0, len(t.raw)-8<<10):]
	return len(p), nil
}

type meter struct {
	past, now, size int64
	part            string
}

func number(s string) int64 {
	n, err := strconv.ParseFloat(s, 64)
	if err != nil || n < 0 {
		return 0
	}
	return int64(n)
}

func (m *meter) read(f []string) (got, size int64) {
	if m.part != f[3] {
		m.past += m.now
		m.part = f[3]
	}
	m.now = number(f[0])
	m.size = max(number(f[1]), number(f[2]))
	return m.past + m.now, m.past + max(m.size, m.now)
}

func (t *Task) Run(ctx context.Context) error {
	f := t.File()
	dir, err := t.room(f)
	if err != nil {
		return err
	}
	private, err := os.MkdirTemp("", "sell-media-private-")
	if err != nil {
		return fetch.WriteFault(err)
	}
	defer os.RemoveAll(private)
	args, err := t.args(f, dir, private)
	if err != nil {
		return fetch.WriteFault(err)
	}
	c, err := command(ctx, dir, args)
	if err != nil {
		return err
	}
	var errs tail
	c.Stderr = &errs
	out, err := c.StdoutPipe()
	if err != nil {
		return fetch.WriteFault(err)
	}
	if err := c.Start(); err != nil {
		return fetch.Fault("engine", err.Error())
	}
	var made string
	var m meter
	lines := bufio.NewScanner(out)
	lines.Buffer(nil, 1<<20)
	for lines.Scan() {
		rest, ours := strings.CutPrefix(lines.Text(), mark)
		if !ours {
			continue
		}
		p := strings.Split(rest, "\t")
		switch {
		case p[0] == "title" && len(p) > 1 && f.Wanted == "":
			if name := fetch.CleanName(strings.Join(p[1:], " ")); name != "" {
				t.set(func(f *fetch.File) { f.Name = name })
				t.moved()
			}
		case p[0] == "file" && len(p) > 1:
			made = p[1]
		case len(p) == 4:
			got, size := m.read(p)
			t.set(func(f *fetch.File) { f.Size, f.Parts = size, []fetch.Part{{To: size, At: got}} })
		}
	}
	if lines.Err() != nil {
		_ = c.Cancel()
		_ = out.Close()
		_ = c.Wait()
		return fetch.Fault(fetch.Status, "invalid progress output")
	}
	err = c.Wait()
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if err != nil {
		return sorted(string(errs.raw))
	}
	return t.finish(dir, made)
}

func (t *Task) finish(dir, made string) error {
	st, err := os.Lstat(made)
	if err != nil || filepath.Dir(made) != dir || !strings.HasPrefix(filepath.Base(made), "media.") || !st.Mode().IsRegular() {
		return fetch.Fault(fetch.Lost, "the finished file is not there")
	}
	f := t.File()
	name := fetch.CleanName(f.Name)
	if f.Wanted != "" {
		name = fetch.CleanName(f.Wanted)
	}
	ext := filepath.Ext(made)
	if !strings.EqualFold(filepath.Ext(name), ext) {
		name = fetch.CleanName(fetch.Short(name, 200) + ext)
	}
	placed, err := fetch.Place(made, f.Dir, name)
	if err != nil {
		return fetch.WriteFault(err)
	}
	Drop(f)
	t.set(func(f *fetch.File) {
		f.Name, f.Temp, f.Inode, f.Size, f.Parts = placed, "", 0, st.Size(), nil
	})
	return nil
}

func Drop(f fetch.File) {
	if !strings.HasPrefix(f.Temp, folder) || filepath.Base(f.Temp) != f.Temp {
		return
	}
	dir := filepath.Join(f.Dir, f.Temp)
	if st, err := os.Lstat(dir); err == nil && st.IsDir() && fetch.Inode(st) == f.Inode {
		os.RemoveAll(dir)
	}
}

type limitedOutput struct{ data bytes.Buffer }

func (b *limitedOutput) Write(p []byte) (int, error) {
	if b.data.Len()+len(p) > 16<<20 {
		return 0, errors.New("media metadata exceeds 16 MiB")
	}
	return b.data.Write(p)
}

type Choice struct {
	Title   string   `json:"title"`
	Heights []int    `json:"heights"`
	Subs    []string `json:"subs"`
	Seconds float64  `json:"seconds"`
}

func Look(ctx context.Context, f fetch.File) (Choice, error) {
	ctx, stop := context.WithTimeout(ctx, 90*time.Second)
	defer stop()
	dir, err := os.MkdirTemp("", "sell-look-")
	if err != nil {
		return Choice{}, fetch.WriteFault(err)
	}
	defer os.RemoveAll(dir)
	args, err := common(f, dir)
	if err != nil {
		return Choice{}, fetch.WriteFault(err)
	}
	c, err := command(ctx, dir, append(args, "--dump-single-json", "--", f.URL))
	if err != nil {
		return Choice{}, err
	}
	var errs tail
	c.Stderr = &errs
	var raw limitedOutput
	c.Stdout = &raw
	err = c.Run()
	if ctx.Err() != nil {
		return Choice{}, fetch.Passing("timed out")
	}
	if err != nil {
		return Choice{}, sorted(string(errs.raw))
	}
	var i struct {
		Title    string
		Duration float64
		Formats  []struct {
			Height int
			Vcodec string
		}
		Subtitles map[string]any
	}
	if err := json.Unmarshal(raw.data.Bytes(), &i); err != nil {
		return Choice{}, errors.Join(fetch.Fault(fetch.Status, "bad answer"), err)
	}
	out := Choice{Title: i.Title, Seconds: i.Duration, Heights: []int{}, Subs: []string{}}
	for _, x := range i.Formats {
		if x.Height > 0 && x.Vcodec != "none" {
			out.Heights = append(out.Heights, x.Height)
		}
	}
	slices.Sort(out.Heights)
	out.Heights = slices.Compact(out.Heights)
	slices.Reverse(out.Heights)
	for s := range i.Subtitles {
		if s != "live_chat" {
			out.Subs = append(out.Subs, s)
		}
	}
	slices.Sort(out.Subs)
	return out, nil
}
