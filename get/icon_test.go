package main

import (
	"strings"
	"testing"

	"sell-get/internal/queue"
)

func TestTheTrayTellsWhatIsGoingOn(t *testing.T) {
	jobs := []queue.View{{State: queue.Running, Size: 200, Got: 50, Rate: 2 << 20}, {State: queue.Running, Size: 200, Got: 150, Rate: 1 << 20}, {State: queue.Running, Seeding: true, Rate: 9 << 20}, {State: queue.Paused}}
	f := face(jobs, map[string]string{"busy": "Downloading"})
	if f.Tip != "Downloading: 2 · 3.0 MB/s · 50%" || f.Menu[3].Off || f.Menu[4].Off {
		t.Fatalf("%+v", f)
	}
	if f = face(append(jobs, queue.View{State: queue.Running}), nil); strings.Contains(f.Tip, "%") {
		t.Fatal("a share of an unknown size: " + f.Tip)
	}
	if f = face(nil, nil); !f.Menu[3].Off || !f.Menu[4].Off || f.Menu[6].Do != "quit" {
		t.Fatalf("%+v", f)
	}
}
