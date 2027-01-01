package ops

import (
	"context"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"golang.org/x/sys/unix"
)

func many(t *testing.T, dir string, n int) {
	t.Helper()
	for i := range n {
		put(t, filepath.Join(dir, fmt.Sprintf("s%d", i%7), fmt.Sprintf("f%d", i)), fmt.Sprint("text ", i))
	}
}

func sameTree(t *testing.T, a, b string) {
	t.Helper()
	must(t, filepath.WalkDir(a, func(p string, d fs.DirEntry, err error) error {
		must(t, err)
		q := b + strings.TrimPrefix(p, a)
		x, err := os.Lstat(p)
		must(t, err)
		y, err := os.Lstat(q)
		must(t, err)
		if x.Mode() != y.Mode() || !x.ModTime().Equal(y.ModTime()) {
			t.Fatalf("%s: %v %v, %v %v", q, x.Mode(), y.Mode(), x.ModTime(), y.ModTime())
		}
		if x.Mode().IsRegular() && body(t, p) != body(t, q) {
			t.Fatal(q)
		}
		return nil
	}))
}

func TestManyHandsCopyTheSameTreeWithItsTimesAndReadOnlyFolders(t *testing.T) {
	a, b := two(t)
	src := filepath.Join(a, "d")
	many(t, src, 700)
	old := time.Unix(1_000_000_000, 0)
	for i := range 7 {
		must(t, os.Chtimes(filepath.Join(src, fmt.Sprintf("s%d", i)), old, old))
	}
	must(t, os.Chmod(filepath.Join(src, "s3"), 0o555))
	t.Cleanup(func() {
		_ = os.Chmod(filepath.Join(src, "s3"), 0o755)
		_ = os.Chmod(filepath.Join(b, "d", "s3"), 0o755)
	})
	must(t, os.Chtimes(src, old, old))
	j := &Job{hands: 8}
	seen := watched(j)
	r := j.Copy(t.Context(), []string{src}, b)
	if len(r.Failed) > 0 || len(r.Made) != 1 {
		t.Fatalf("%+v", r)
	}
	sameTree(t, src, filepath.Join(b, "d"))
	last := (*seen)[len(*seen)-1]
	if last.Files != 700 || last.AllFiles != 700 || last.Bytes != last.AllBytes {
		t.Fatalf("%+v", last)
	}
	for i := 1; i < len(*seen); i++ {
		if (*seen)[i].Bytes < (*seen)[i-1].Bytes {
			t.Fatal("the amount went back")
		}
	}
	noParts(t, b)
}

func TestManyHandsListWhatWasMadeInTheOrderAsked(t *testing.T) {
	a, b := two(t)
	src := []string{}
	for i := range 200 {
		src = append(src, put(t, filepath.Join(a, fmt.Sprintf("f%d", i)), strings.Repeat("x", (200-i)*500)))
	}
	r := (&Job{hands: 8}).Copy(t.Context(), src, b)
	if len(r.Made) != 200 {
		t.Fatalf("%d", len(r.Made))
	}
	for i, m := range r.Made {
		if m.From != src[i] {
			t.Fatalf("%d: %s", i, m.From)
		}
	}
}

func TestManyHandsNeverOverwriteAFileThatAppearsMeanwhile(t *testing.T) {
	for _, how := range []string{Skip, Both, Replace} {
		t.Run(how, func(t *testing.T) {
			a, b := two(t)
			src := filepath.Join(a, "d")
			many(t, src, 300)
			asked := 0
			j := &Job{hands: 8, Ask: picks(Choice{Do: how}, &asked)}
			var once atomic.Bool
			j.Report = func(p Progress) {
				if p.Files > 20 && !once.Swap(true) {
					for i := range 300 {
						q := filepath.Join(b, "d", fmt.Sprintf("s%d", i%7), fmt.Sprintf("f%d", i))
						if f, err := os.OpenFile(q, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600); err == nil {
							_, _ = f.WriteString("theirs")
							f.Close()
						}
					}
				}
			}
			r := j.Copy(t.Context(), []string{src}, b)
			if len(r.Failed) > 0 || asked == 0 {
				t.Fatalf("asked %d %+v", asked, r)
			}
			theirs := 0
			_ = filepath.WalkDir(b, func(p string, d fs.DirEntry, _ error) error {
				if d.Type().IsRegular() && body(t, p) == "theirs" {
					theirs++
				}
				return nil
			})
			if want := map[string]int{Skip: asked, Both: asked, Replace: 0}[how]; theirs != want {
				t.Fatalf("%d of theirs, asked about %d", theirs, asked)
			}
			noParts(t, b)
		})
	}
}

func TestManyHandsAskAboutTwoSourcesWithOneName(t *testing.T) {
	a, b := two(t)
	x, y := put(t, filepath.Join(a, "x", "n"), strings.Repeat("first", 1<<18)), put(t, filepath.Join(a, "y", "n"), "second")
	for range 20 {
		asked := 0
		r := (&Job{hands: 8, Ask: picks(Choice{Do: Replace}, &asked)}).Copy(t.Context(), []string{x, y}, b)
		if asked != 1 || len(r.Failed) > 0 || body(t, filepath.Join(b, "n")) != "second" {
			t.Fatalf("asked %d %+v", asked, r)
		}
		must(t, os.Remove(filepath.Join(b, "n")))
	}
}

func TestManyHandsStopAndLeaveNothingHalfDone(t *testing.T) {
	a, b := two(t)
	src := filepath.Join(a, "d")
	many(t, src, 500)
	ctx, cancel := context.WithCancel(t.Context())
	j := &Job{hands: 8, Report: func(p Progress) {
		if p.Files == 50 {
			cancel()
		}
	}}
	r := j.Copy(ctx, []string{src}, b)
	if !r.Cancelled || len(r.Failed) > 0 {
		t.Fatalf("%+v", r)
	}
	n := 0
	_ = filepath.WalkDir(b, func(p string, d fs.DirEntry, _ error) error {
		if d.Type().IsRegular() {
			n++
			if !strings.HasPrefix(body(t, p), "text ") {
				t.Errorf("half a file: %s", p)
			}
		}
		return nil
	})
	if n < 50 || n > 500-64 {
		t.Fatalf("%d files", n)
	}
	noParts(t, b)
}

func TestALostDriveIsToldOnceAndLeavesNoHalfFile(t *testing.T) {
	a, b := two(t)
	src := filepath.Join(a, "d")
	many(t, src, 300)
	var n atomic.Int32
	j := &Job{hands: 8, Check: true, settle: func(*os.File) error {
		if n.Add(1) > 40 {
			return unix.ENOSPC
		}
		return nil
	}}
	r := j.Copy(t.Context(), []string{src}, b)
	if len(r.Failed) != 1 || r.Failed[0].Code != "space" {
		t.Fatalf("%+v", r.Failed)
	}
	noParts(t, b)
}

func TestAFailedLastWriteFailsEveryItemOfEveryHand(t *testing.T) {
	a, b := two(t)
	src := []string{}
	for i := range 120 {
		src = append(src, put(t, filepath.Join(a, fmt.Sprintf("f%d", i)), "x"))
	}
	r := (&Job{hands: 8, flush: func(int) error { return unix.EIO }}).Copy(t.Context(), src, b)
	if len(r.Made) != 0 || len(r.Failed) != 120 {
		t.Fatalf("made %d, failed %d", len(r.Made), len(r.Failed))
	}
}

func TestStoppingListsExactlyWhatIsThere(t *testing.T) {
	a, b := two(t)
	src := []string{}
	for i := range 400 {
		src = append(src, put(t, filepath.Join(a, fmt.Sprintf("f%d", i)), "x"))
	}
	ctx, cancel := context.WithCancel(t.Context())
	j := &Job{hands: 8, Report: func(p Progress) {
		if p.Files == 30 {
			cancel()
		}
	}}
	r := j.Copy(ctx, src, b)
	there, err := os.ReadDir(b)
	must(t, err)
	if len(there) != len(r.Made) || len(there) < 30 {
		t.Fatalf("%d there, %d listed", len(there), len(r.Made))
	}
}

func TestACheckedCopyFindsADamagedOne(t *testing.T) {
	a, b := two(t)
	p := put(t, filepath.Join(a, "n"), "good")
	j := &Job{Check: true, settle: func(f *os.File) error {
		_, err := f.WriteAt([]byte("B"), 0)
		return err
	}}
	r := j.Copy(t.Context(), []string{p}, b)
	if len(r.Failed) != 1 || r.Failed[0].Code != "differs" {
		t.Fatalf("%+v", r)
	}
	gone(t, filepath.Join(b, "n"))
	if r = (&Job{Check: true}).Copy(t.Context(), []string{p}, b); len(r.Failed) > 0 || body(t, filepath.Join(b, "n")) != "good" {
		t.Fatalf("%+v", r)
	}
}

func TestTooLittleRoomIsAskedAboutBeforeAnythingIsWritten(t *testing.T) {
	a, b := two(t)
	p := put(t, filepath.Join(a, "n"), "12345")
	for _, goOn := range []bool{false, true} {
		asked := 0
		j := &Job{free: func(string) int64 { return 3 }, Short: func(_ context.Context, need, free int64) bool {
			if asked++; need != 5 || free != 3 {
				t.Errorf("%d %d", need, free)
			}
			return goOn
		}}
		r := j.Copy(t.Context(), []string{p}, b)
		if asked != 1 || r.Cancelled == goOn || (len(r.Made) == 1) != goOn {
			t.Fatalf("%v: %+v", goOn, r)
		}
	}
}

func TestAnItemThatWasNeverCountedIsNotTakenOff(t *testing.T) {
	a, b := two(t)
	far, near := put(t, filepath.Join(a, "far"), "12345"), put(t, filepath.Join(a, "near"), "123")
	put(t, filepath.Join(b, "near"), "x")
	asked := 0
	j := across()
	j.crossed = func(from, to string) error {
		if from == far {
			return unix.EXDEV
		}
		return renameNew(from, to)
	}
	j.apart = func(s, _ string) bool { return s == far }
	j.Ask = picks(Choice{Do: Skip}, &asked)
	seen := watched(j)
	j.Move(t.Context(), []string{near, far}, b)
	if last := (*seen)[len(*seen)-1]; asked != 1 || last.AllBytes != 5 || last.AllFiles != 1 {
		t.Fatalf("%+v", last)
	}
}

func TestReplaceOnlyWhenNewer(t *testing.T) {
	a, b := two(t)
	now := time.Now()
	for n, d := range map[string]time.Duration{"newer": time.Hour, "older": -time.Hour, "same": time.Second} {
		p := put(t, filepath.Join(a, "d", n), "mine")
		must(t, os.Chtimes(p, now.Add(d), now.Add(d)))
		q := put(t, filepath.Join(b, "d", n), "theirs")
		must(t, os.Chtimes(q, now, now))
	}
	asked := 0
	r := (&Job{Ask: picks(Choice{Do: Newer, All: true}, &asked)}).Copy(t.Context(), []string{filepath.Join(a, "d")}, b)
	if asked != 1 || len(r.Failed) > 0 || r.Skipped != 2 {
		t.Fatalf("asked %d %+v", asked, r)
	}
	for n, want := range map[string]string{"newer": "mine", "older": "theirs", "same": "theirs"} {
		if got := body(t, filepath.Join(b, "d", n)); got != want {
			t.Fatalf("%s: %s", n, got)
		}
	}
}

func TestAFullDiskEndsTheWholeWalkWithManyHands(t *testing.T) {
	a, b := two(t)
	src := filepath.Join(a, "d")
	for i := range 300 {
		put(t, filepath.Join(src, fmt.Sprintf("s%03d", i), "f"), "x")
	}
	var n atomic.Int32
	asked := 0
	j := &Job{hands: 8, Check: true, Ask: func(context.Context, Clash) Choice { asked++; return Choice{Do: Skip} }, settle: func(*os.File) error {
		if n.Add(1) > 5 {
			return unix.ENOSPC
		}
		return nil
	}}
	r := j.Copy(t.Context(), []string{src}, b)
	dirs, _ := os.ReadDir(filepath.Join(b, "d"))
	if len(r.Failed) != 1 || len(dirs) > 150 || asked != 0 {
		t.Fatalf("%+v, %d folders, asked %d", r.Failed, len(dirs), asked)
	}
}

func TestStopAnsweredToAClashStopsEveryHand(t *testing.T) {
	a, b := two(t)
	src := []string{}
	for i := range 20 {
		src = append(src, put(t, filepath.Join(a, fmt.Sprintf("f%d", i)), "text"))
	}
	src = append(src, put(t, filepath.Join(a, "n"), "new"))
	old := put(t, filepath.Join(b, "n"), "old")
	answered := make(chan struct{})
	var once sync.Once
	j := &Job{hands: 4}
	j.Ask = func(context.Context, Clash) Choice {
		close(answered)
		return Choice{Do: Stop}
	}
	j.Report = func(Progress) {
		once.Do(func() {
			<-answered
			select {
			case <-j.ctx.Done():
			case <-time.After(time.Second):
			}
		})
	}
	r := j.Copy(t.Context(), src, b)
	left, err := os.ReadDir(b)
	must(t, err)
	if !r.Cancelled || len(r.Made) > 0 || len(r.Failed) > 0 || len(left) != 1 || body(t, old) != "old" {
		t.Fatalf("%d there, %+v", len(left), r)
	}
}
