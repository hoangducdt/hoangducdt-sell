package archive

import (
	"bytes"
	"context"
	"errors"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"

	"golang.org/x/sys/unix"

	"sell-files/internal/ops"
	"sell-files/internal/paths"
)

type Entry struct {
	Path      string `json:"path"`
	Dir       bool   `json:"dir"`
	Size      int64  `json:"size"`
	Packed    int64  `json:"packed"`
	Encrypted bool   `json:"encrypted"`
}

type CreateOpts struct {
	Level        int
	EncryptNames bool
	SplitMB      int
}

func safeEntryPath(p string) bool {
	if p == "" || strings.HasPrefix(p, "/") || strings.HasPrefix(p, "-") || strings.ContainsRune(p, 0) {
		return false
	}
	clean := filepath.Clean(strings.ReplaceAll(p, "\\", "/"))
	if clean == "." || clean == ".." || strings.HasPrefix(clean, "../") || strings.HasPrefix(clean, "/") {
		return false
	}
	for _, seg := range strings.Split(clean, "/") {
		if seg == ".." {
			return false
		}
	}
	return true
}

func isEditableArchive(p string) bool {
	low := strings.ToLower(p)
	return strings.HasSuffix(low, ".zip") || strings.HasSuffix(low, ".7z")
}

func run7z(ctx context.Context, stdin string, args ...string) ([]byte, []byte, error) {
	cmd := exec.CommandContext(ctx, "7z", args...)
	cmd.Stdin = strings.NewReader(stdin)
	var out, errBuf bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &errBuf
	err := cmd.Run()
	return out.Bytes(), errBuf.Bytes(), err
}

func classify7zErr(stderr []byte, err error) error {
	if err == nil {
		return nil
	}
	low := strings.ToLower(string(stderr))
	if strings.Contains(low, "wrong password") || strings.Contains(low, "can not open encrypted archive") || strings.Contains(low, "cannot open encrypted archive") {
		return ErrPassword
	}
	return ErrBroken
}

func parseSlt(raw []byte) []Entry {
	var out []Entry
	var cur *Entry
	flush := func() {
		if cur != nil && cur.Path != "" && safeEntryPath(cur.Path) {
			out = append(out, *cur)
		}
		cur = nil
	}
	for _, line := range strings.Split(strings.ReplaceAll(string(raw), "\r\n", "\n"), "\n") {
		t := strings.TrimSpace(line)
		if t == "" {
			flush()
			continue
		}
		k, v, ok := strings.Cut(t, " = ")
		if !ok {
			if strings.HasSuffix(t, " =") {
				k, v, ok = strings.TrimSuffix(t, " ="), "", true
			} else {
				continue
			}
		}
		if k == "Path" {
			flush()
			cur = &Entry{Path: strings.ReplaceAll(v, "\\", "/")}
			continue
		}
		if cur == nil {
			continue
		}
		switch k {
		case "Size":
			cur.Size, _ = strconv.ParseInt(v, 10, 64)
		case "Packed Size":
			cur.Packed, _ = strconv.ParseInt(v, 10, 64)
		case "Folder":
			cur.Dir = v == "+"
		case "Encrypted":
			cur.Encrypted = v == "+"
		}
	}
	flush()
	return out
}

func List(ctx context.Context, archivePath, password string) ([]Entry, error) {
	if !filepath.IsAbs(archivePath) {
		return nil, unix.EINVAL
	}
	if !typeable(password) {
		return nil, ErrPassword
	}
	stdin := password + "\n"
	out, errBuf, err := run7z(ctx, stdin, "l", "-slt", "-ba", "--", archivePath)
	if err != nil {
		return nil, classify7zErr(errBuf, err)
	}
	return parseSlt(out), nil
}

func Preview(ctx context.Context, archivePath, entryPath, password string, maxBytes int64) ([]byte, error) {
	if !filepath.IsAbs(archivePath) || !safeEntryPath(entryPath) {
		return nil, unix.EINVAL
	}
	if !typeable(password) {
		return nil, ErrPassword
	}
	if maxBytes <= 0 || maxBytes > 1<<20 {
		maxBytes = 256 << 10
	}
	cmd := exec.CommandContext(ctx, "7z", "x", "-so", "-y", "--", archivePath, entryPath)
	cmd.Stdin = strings.NewReader(password + "\n")
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	var errBuf bytes.Buffer
	cmd.Stderr = &errBuf
	if err := cmd.Start(); err != nil {
		return nil, ErrTool
	}
	data, readErr := io.ReadAll(io.LimitReader(stdout, maxBytes))
	_, _ = io.Copy(io.Discard, stdout)
	waitErr := cmd.Wait()
	if waitErr != nil {
		return nil, classify7zErr(errBuf.Bytes(), waitErr)
	}
	if readErr != nil {
		return nil, readErr
	}
	return data, nil
}

func ExtractSelected(ctx context.Context, archivePath string, entries []string, destDir, password string) error {
	if !filepath.IsAbs(archivePath) || !filepath.IsAbs(destDir) || len(entries) == 0 {
		return unix.EINVAL
	}
	if !typeable(password) {
		return ErrPassword
	}
	for _, e := range entries {
		if !safeEntryPath(e) {
			return ErrOutside
		}
	}
	stage, err := os.MkdirTemp(destDir, ".sell-sel-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(stage)
	args := append([]string{"x", "-y", "-bso0", "-bsp0", "-o" + stage, "--", archivePath}, entries...)
	_, errBuf, err := run7z(ctx, password+"\n", args...)
	if err != nil {
		return classify7zErr(errBuf, err)
	}
	return filepath.WalkDir(stage, func(p string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		rel, err := filepath.Rel(stage, p)
		if err != nil || rel == "." {
			return err
		}
		if !safeEntryPath(rel) {
			return ErrOutside
		}
		if d.Type()&fs.ModeSymlink != 0 {
			target, err := os.Readlink(p)
			if err != nil || !Inner(rel, target) {
				return ErrOutside
			}
		}
		dst := filepath.Join(destDir, rel)
		if d.IsDir() {
			return os.MkdirAll(dst, 0o755)
		}
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			return err
		}
		return os.Rename(p, dst)
	})
}

func Test(ctx context.Context, archivePath, password string) error {
	if !filepath.IsAbs(archivePath) {
		return unix.EINVAL
	}
	if !typeable(password) {
		return ErrPassword
	}
	_, errBuf, err := run7z(ctx, password+"\n", "t", "-y", "-bso0", "-bsp0", "--", archivePath)
	return classify7zErr(errBuf, err)
}

func Add(ctx context.Context, archivePath string, srcPaths []string, password string) error {
	if !filepath.IsAbs(archivePath) || !isEditableArchive(archivePath) || len(srcPaths) == 0 {
		return ErrFormat
	}
	if !typeable(password) {
		return ErrPassword
	}
	for _, s := range srcPaths {
		if !filepath.IsAbs(s) {
			return unix.EINVAL
		}
	}
	args := []string{"a", "-y", "-bso0", "-bsp0"}
	stdin := ""
	if password != "" {
		args = append(args, "-p")
		stdin = password + "\n" + password + "\n"
	}
	args = append(args, "--", archivePath)
	args = append(args, srcPaths...)
	_, errBuf, err := run7z(ctx, stdin, args...)
	return classify7zErr(errBuf, err)
}

func Delete(ctx context.Context, archivePath string, entries []string, password string) error {
	if !filepath.IsAbs(archivePath) || !isEditableArchive(archivePath) || len(entries) == 0 {
		return ErrFormat
	}
	if !typeable(password) {
		return ErrPassword
	}
	for _, e := range entries {
		if !safeEntryPath(e) {
			return ErrOutside
		}
	}
	args := append([]string{"d", "-y", "-bso0", "-bsp0", "--", archivePath}, entries...)
	_, errBuf, err := run7z(ctx, password+"\n", args...)
	return classify7zErr(errBuf, err)
}

func Rename(ctx context.Context, archivePath, oldName, newName, password string) error {
	if !filepath.IsAbs(archivePath) || !isEditableArchive(archivePath) {
		return ErrFormat
	}
	if !safeEntryPath(oldName) || !safeEntryPath(newName) {
		return ErrOutside
	}
	if !typeable(password) {
		return ErrPassword
	}
	_, errBuf, err := run7z(ctx, password+"\n", "rn", "-y", "-bso0", "-bsp0", "--", archivePath, oldName, newName)
	return classify7zErr(errBuf, err)
}

func (t *Task) CreateWithOpts(ctx context.Context, src []string, dir, name, ext, password string, opts CreateOpts) ops.Result {
	use7z := (ext == ".7z" && (password != "" || opts.EncryptNames || opts.SplitMB > 0 || opts.Level != 5)) ||
		(ext == ".zip" && (opts.SplitMB > 0 || opts.Level != 5))
	if !use7z {
		return t.Create(ctx, src, dir, name, ext, password)
	}
	if !typeable(password) {
		t.fail(filepath.Join(dir, name+ext), ErrPassword)
		return t.res
	}
	if !paths.ValidName(name + ext) {
		t.fail(filepath.Join(dir, name+ext), unix.EINVAL)
		return t.res
	}
	level := opts.Level
	if level < 0 || level > 9 {
		level = 5
	}
	dest := filepath.Join(dir, name+ext)
	args := []string{"a", "-y", "-bso0", "-bsp0", "-mx=" + strconv.Itoa(level)}
	stdin := ""
	if password != "" {
		args = append(args, "-p")
		if ext == ".7z" && opts.EncryptNames {
			args = append(args, "-mhe=on")
		}
		if ext == ".zip" {
			args = append(args, "-mem=AES256")
		}
		stdin = password + "\n" + password + "\n"
	}
	if opts.SplitMB > 0 {
		args = append(args, "-v"+strconv.Itoa(opts.SplitMB)+"m")
	}
	args = append(args, "--", dest)
	args = append(args, src...)
	_, errBuf, err := run7z(ctx, stdin, args...)
	if err != nil {
		t.fail(dest, classify7zErr(errBuf, err))
		return t.res
	}
	made := dest
	if opts.SplitMB > 0 {
		if _, err := os.Stat(dest + ".001"); err == nil {
			made = dest + ".001"
		}
	}
	t.res.Made = append(t.res.Made, ops.Pair{From: src[0], To: made})
	return t.res
}

func ErrCode(err error) string {
	switch {
	case err == nil:
		return ""
	case errors.Is(err, ErrPassword):
		return "password"
	case errors.Is(err, ErrOutside):
		return "outside"
	case errors.Is(err, ErrFormat):
		return "format"
	default:
		return "broken"
	}
}
