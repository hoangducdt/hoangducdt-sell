package watch

import (
	"os"
	"path/filepath"
	"sell-files/internal/ops"
	"testing"
	"time"
)

func TestTellsOncePerBurstAndStopsWhenUnset(t *testing.T) {
	a, b := t.TempDir(), t.TempDir()
	got := make(chan string, 100)
	w, err := New(func(d string) { got <- d })
	if err != nil {
		t.Fatal(err)
	}
	defer w.Close()
	w.Set([]string{a, b})
	for _, n := range []string{"1", "2", "3"} {
		_ = os.WriteFile(filepath.Join(a, n), nil, 0o600)
	}
	select {
	case d := <-got:
		if d != a {
			t.Fatal(d)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("silent")
	}
	select {
	case d := <-got:
		t.Fatal("twice ", d)
	case <-time.After(400 * time.Millisecond):
	}
	_ = os.WriteFile(filepath.Join(a, "late"), nil, 0o600)
	select {
	case <-got:
	case <-time.After(3 * time.Second):
		t.Fatal("deaf after the first burst")
	}
	w.Set([]string{b})
	_ = os.WriteFile(filepath.Join(a, "4"), nil, 0o600)
	half, err := ops.NewPart(b)
	if err != nil {
		t.Fatal(err)
	}
	defer half.Close()
	_, _ = half.WriteString("half")
	select {
	case d := <-got:
		t.Fatal("told about ", d)
	case <-time.After(time.Second):
	}
	_ = os.WriteFile(filepath.Join(b, ".sell-part-0123456789abcdef"), nil, 0o600)
	select {
	case <-got:
	case <-time.After(3 * time.Second):
		t.Fatal("a file of the user's named like a half file went unseen")
	}
	time.Sleep(time.Second)
	for len(got) > 0 {
		<-got
	}
	_ = os.WriteFile(filepath.Join(b, "#12"), []byte("x"), 0o600)
	select {
	case <-got:
	case <-time.After(3 * time.Second):
		t.Fatal("a file of the user's named #12 went unseen")
	}
}
