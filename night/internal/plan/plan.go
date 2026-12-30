package plan

import (
	"errors"
	"fmt"
	"time"

	"sell-night/internal/colour"
)

const (
	day   = 24 * 60 * 60
	fades = 60 * 60

	during  = 10 * time.Second
	between = time.Minute
)

type Order struct {
	Temp    float64 `json:"temp"`
	Always  bool    `json:"always"`
	Sunset  string  `json:"sunset"`
	Sunrise string  `json:"sunrise"`
}

type Plan struct {
	temp            float64
	always          bool
	sunset, sunrise int
}

func clock(s string) (int, error) {
	var h, m int
	var rest string
	if n, _ := fmt.Sscanf(s+" .", "%d:%d %s", &h, &m, &rest); n != 3 || rest != "." || h < 0 || h > 23 || m < 0 || m > 59 {
		return 0, errors.New("not a time of day: " + s)
	}
	return h*3600 + m*60, nil
}

func From(o Order) (Plan, error) {
	p := Plan{temp: colour.Clamp(o.Temp), always: o.Always}
	if o.Temp <= 0 {
		return p, errors.New("no temperature")
	}
	if o.Always {
		return p, nil
	}
	var err error
	if p.sunset, err = clock(o.Sunset); err != nil {
		return p, err
	}
	p.sunrise, err = clock(o.Sunrise)
	return p, err
}

func (p Plan) At(now time.Time) (kelvin float64, next time.Duration) {
	if p.always {
		return p.temp, between
	}
	at := now.Hour()*3600 + now.Minute()*60 + now.Second()
	in := (at - p.sunset + day) % day
	night := (p.sunrise - p.sunset + day) % day
	if in >= night {
		return colour.Coldest, min(between, time.Duration(day-in)*time.Second)
	}
	part := min(1, float64(in)/fades, float64(night-in)/fades)
	if part < 1 {
		return colour.Mix(colour.Coldest, p.temp, part), during
	}
	return p.temp, between
}
