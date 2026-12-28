package colour

import (
	"encoding/binary"
	"math"
)

const (
	Coldest = 6500
	Warmest = 1700
)

func Clamp(kelvin float64) float64 { return max(Warmest, min(Coldest, kelvin)) }

func Mix(from, to, part float64) float64 {
	part = max(0, min(1, part))
	return 1 / ((1-part)/from + part/to)
}

func planck(t float64) (r, g, b float64) {
	var x, y float64
	if t < 4000 {
		x = -0.2661239e9/(t*t*t) - 0.2343589e6/(t*t) + 0.8776956e3/t + 0.179910
	} else {
		x = -3.0258469e9/(t*t*t) + 2.1070379e6/(t*t) + 0.2226347e3/t + 0.240390
	}
	switch {
	case t < 2222:
		y = -1.1063814*x*x*x - 1.34811020*x*x + 2.18555832*x - 0.20219683
	case t < 4000:
		y = -0.9549476*x*x*x - 1.37418593*x*x + 2.09137015*x - 0.16748867
	default:
		y = 3.0817580*x*x*x - 5.87338670*x*x + 3.75112997*x - 0.37001483
	}
	X, Z := x/y, (1-x-y)/y
	return 3.2404542*X - 1.5371385 - 0.4985314*Z, -0.9692660*X + 1.8760108 + 0.0415560*Z, 0.0556434*X - 0.2040259 + 1.0572252*Z
}

func Scale(kelvin float64) [3]float64 {
	r, g, b := planck(Clamp(kelvin))
	r0, g0, b0 := planck(Coldest)
	out := [3]float64{max(0, r/r0), max(0, g/g0), max(0, b/b0)}
	top := max(out[0], out[1], out[2])
	for i := range out {
		out[i] = math.Pow(out[i]/top, 1/2.2)
	}
	return out
}

func Ramps(size int, scale [3]float64) []byte {
	out := make([]byte, 0, size*6)
	for _, s := range scale {
		for i := range size {
			out = binary.NativeEndian.AppendUint16(out, uint16(math.Round(65535*s*float64(i)/float64(max(1, size-1)))))
		}
	}
	return out
}
