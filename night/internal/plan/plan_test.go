package plan

import (
	"math"
	"testing"
	"time"
)

func at(h, m int) time.Time { return time.Date(2026, 12, 29, h, m, 0, 0, time.Local) }

func TestAnHourToWarmUpAndAnHourToCoolDownAcrossMidnight(t *testing.T) {
	p, err := From(Order{Temp: 4000, Sunset: "19:00", Sunrise: "6:30"})
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct{ h, m, want int }{{18, 59, 6500}, {19, 0, 6500}, {20, 0, 4000}, {23, 59, 4000}, {0, 0, 4000}, {5, 30, 4000}, {6, 30, 6500}, {12, 0, 6500}} {
		if k, _ := p.At(at(c.h, c.m)); math.Abs(k-float64(c.want)) > 1 {
			t.Errorf("%d:%02d %v", c.h, c.m, k)
		}
	}
	half, soon := p.At(at(19, 30))
	back, _ := p.At(at(6, 0))
	if half <= 4000 || half >= 6500 || math.Abs(half-back) > 1 || soon > during {
		t.Error(half, back, soon)
	}
	if _, next := p.At(at(18, 59).Add(50 * time.Second)); next != 10*time.Second {
		t.Error("late for sunset", next)
	}
}

func TestAShortNightAndNoNight(t *testing.T) {
	p, _ := From(Order{Temp: 3000, Sunset: "10:00", Sunrise: "11:00"})
	top, _ := p.At(at(10, 30))
	if top <= 3000 || top >= 6500 {
		t.Error(top)
	}
	p, _ = From(Order{Temp: 3000, Sunset: "10:00", Sunrise: "10:00"})
	if k, _ := p.At(at(10, 0)); k != 6500 {
		t.Error(k)
	}
}

func TestAlwaysAndRefusals(t *testing.T) {
	p, err := From(Order{Temp: 2500, Always: true, Sunset: "x"})
	if k, _ := p.At(at(12, 0)); err != nil || k != 2500 {
		t.Error(k, err)
	}
	for _, o := range []Order{{}, {Temp: 4000}, {Temp: 4000, Sunset: "24:00", Sunrise: "06:00"}, {Temp: 4000, Sunset: "19:00", Sunrise: "6:60"}, {Temp: 4000, Sunset: "19:00x", Sunrise: "6:00"}, {Temp: -1, Always: true}} {
		if _, err := From(o); err == nil {
			t.Errorf("%+v", o)
		}
	}
}
