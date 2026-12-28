package colour

import (
	"encoding/binary"
	"math"
	"testing"
)

func TestDaylightChangesNothing(t *testing.T) {
	if s := Scale(6500); s != [3]float64{1, 1, 1} {
		t.Fatal(s)
	}
	r := Ramps(256, Scale(6500))
	if len(r) != 256*6 {
		t.Fatal(len(r))
	}
	for i := range 256 * 3 {
		if got, want := binary.NativeEndian.Uint16(r[i*2:]), uint16(i%256*257); got != want {
			t.Fatal(i, got, want)
		}
	}
}

func TestWarmerNeverJumpsAndNeverTurnsBlueUp(t *testing.T) {
	last := Scale(Coldest)
	for k := float64(Coldest); k >= Warmest; k -= 10 {
		s := Scale(k)
		if s[0] != 1 || s[1] > last[1]+1e-9 || s[2] > last[2]+1e-9 || k > 2100 && (last[1]-s[1] > 0.01 || last[2]-s[2] > 0.02) {
			t.Fatal(k, last, s)
		}
		last = s
	}
	if s := Scale(4000); math.Abs(s[1]-0.83) > 0.05 || math.Abs(s[2]-0.65) > 0.08 {
		t.Fatal(s)
	}
	if Scale(100) != Scale(Warmest) || Scale(20000) != Scale(Coldest) {
		t.Fatal("out of range")
	}
}

func TestMix(t *testing.T) {
	if Mix(6500, 4000, 0) != 6500 || math.Abs(Mix(6500, 4000, 1)-4000) > 1e-6 || Mix(6500, 4000, 7) != Mix(6500, 4000, 1) {
		t.Fatal("ends")
	}
	if m := Mix(6500, 4000, 0.5); m >= 5250 || m <= 4000 {
		t.Fatal(m)
	}
}

func TestOneStepRampDoesNotDivideByZero(t *testing.T) {
	if len(Ramps(1, [3]float64{1, 1, 1})) != 6 || len(Ramps(0, [3]float64{1, 1, 1})) != 0 {
		t.Fatal("sizes")
	}
}
