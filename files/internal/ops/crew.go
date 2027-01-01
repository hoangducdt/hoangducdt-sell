package ops

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"

	"golang.org/x/sys/unix"
)

const mostHands = 8

type errand struct {
	src, to, root string
	top           bool
	item          copiedItem
	err           error
}

type crew struct {
	todo    chan errand
	done    chan errand
	going   sync.WaitGroup
	out     map[string]bool
	clashed []errand
}

func (j *Job) hire(src []string, dir string) {
	n := j.hands
	if n == 0 {
		n = handsFor(src, dir)
	}
	if n < 2 {
		return
	}
	j.crew = &crew{todo: make(chan errand, 64), done: make(chan errand, 64), out: map[string]bool{}}
	for range n {
		j.crew.going.Go(func() {
			for e := range j.crew.todo {
				if e.err = errStopped; !j.halted.Load() {
					e.item, e.err = j.carry(e.src, e.to, false)
				}
				j.crew.done <- e
			}
		})
	}
}

func (j *Job) dismiss() {
	if j.crew == nil {
		return
	}
	_ = j.finish()
	close(j.crew.todo)
	j.crew.going.Wait()
	j.crew = nil
}

func (j *Job) underway(to string) bool { return j.crew != nil && j.crew.out[to] }

func (j *Job) hand(src, to string, top bool) bool {
	if j.crew == nil || j.alone {
		return false
	}
	j.tidy(filepath.Dir(to))
	j.crew.out[to] = true
	e := errand{src: src, to: to, root: j.root, top: top}
	for {
		select {
		case j.crew.todo <- e:
			return true
		case back := <-j.crew.done:
			j.took(back)
		}
	}
}

func (j *Job) took(e errand) {
	delete(j.crew.out, e.to)
	switch {
	case e.err == nil:
		j.landedFile(e.item, e.root)
		j.made(e.top, e.src, e.to)
	case errors.Is(e.err, fs.ErrExist):
		j.crew.clashed = append(j.crew.clashed, e)
	default:
		j.note(e.src, e.err)
	}
}

func (j *Job) drain() error {
	if j.crew == nil {
		return nil
	}
	for len(j.crew.out) > 0 {
		j.took(<-j.crew.done)
	}
	again, root, alone := j.crew.clashed, j.root, j.alone
	j.crew.clashed, j.alone = nil, true
	for _, e := range again {
		j.root = e.root
		if !j.halted.Load() && !j.note(e.src, j.copyAny(e.src, e.to, e.top)) {
			break
		}
	}
	j.root, j.alone = root, alone
	if j.halted.Load() {
		return errStopped
	}
	return j.ctx.Err()
}

func handsFor(src []string, dir string) int {
	seen := map[string]bool{dir: true}
	if !manyAtOnce(dir) {
		return 1
	}
	for _, s := range src {
		if d := filepath.Dir(s); !seen[d] {
			seen[d] = true
			if !manyAtOnce(d) {
				return 1
			}
		}
	}
	return max(2, min(mostHands, runtime.NumCPU()))
}

func manyAtOnce(dir string) bool {
	var sf unix.Statfs_t
	if unix.Statfs(dir, &sf) != nil {
		return false
	}
	switch sf.Type {
	case unix.TMPFS_MAGIC:
		return true
	case unix.BTRFS_SUPER_MAGIC, unix.EXT4_SUPER_MAGIC, unix.XFS_SUPER_MAGIC, unix.F2FS_SUPER_MAGIC:
	default:
		return false
	}
	block := blockOf(dir)
	return block != "" && !overUSB(block, 4) && spinFree(block)
}

func spinFree(block string) bool {
	at, err := filepath.EvalSymlinks(block)
	if err != nil || strings.Contains(at, "/mmc") {
		return false
	}
	for _, d := range []string{at, filepath.Dir(at)} {
		if b, err := os.ReadFile(filepath.Join(d, "queue/rotational")); err == nil {
			return strings.TrimSpace(string(b)) == "0"
		}
	}
	return false
}
