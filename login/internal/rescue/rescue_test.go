package rescue

import (
	"os"
	"reflect"
	"strings"
	"sync"
	"testing"

	"sell-login/internal/face"
)

var loaded = sync.OnceValues(face.Load)

func screen(t *testing.T, people ...Person) *Screen {
	t.Helper()
	f, err := loaded()
	if err != nil {
		t.Fatal(err)
	}
	return New(f, "vi", people, "binh", map[string]string{"binh": "gnome"}, "niri")
}

func press(s *Screen, text string) Do {
	var d Do
	events, _ := Parse([]byte(text))
	for _, e := range events {
		d = s.Press(e)
	}
	return d
}

func sent(d Do) string {
	var b strings.Builder
	for _, l := range d.Send {
		b.Write(l)
	}
	return b.String()
}

var two = []Person{{"an", "An"}, {"binh", "Bình"}}

func TestEveryWordHasGlyphs(t *testing.T) {
	f, err := face.Load()
	if err != nil {
		t.Fatal(err)
	}
	for name, w := range languages {
		v := reflect.ValueOf(*w)
		for i := range v.NumField() {
			if v.Field(i).Kind() == reflect.String && (v.Field(i).String() == "" || !f.Has(v.Field(i).String())) {
				t.Errorf("%s %s: %q", name, v.Type().Field(i).Name, v.Field(i))
			}
		}
		for _, r := range w.Reasons {
			if !f.Has(r) {
				t.Errorf("%s: %q", name, r)
			}
		}
	}
}

func TestSignIn(t *testing.T) {
	s := screen(t, two...)
	d := press(s, "mật khẩu\r")
	if !d.Open || d.User != "binh" || d.Session != "gnome" {
		t.Fatal(d)
	}
	if got := sent(s.Heard("secret Password: ")); got != "mật khẩu\n" {
		t.Fatalf("%q", got)
	}
	if s.kept != nil || len(s.field) != 0 {
		t.Fatal("the password is still here")
	}
	if d := press(s, "x\r"); d.Open || d.Send != nil {
		t.Fatal("sent while waiting", d)
	}
	if d := s.Heard("ask Code:"); d.Send != nil || s.hidden || s.prompt != "Code:" {
		t.Fatal(d, s.hidden, s.prompt)
	}
	if got := sent(press(s, "123\r")); got != "123\n" {
		t.Fatalf("%q", got)
	}
	if d := s.Heard("done 4"); !d.Close || !s.Gone {
		t.Fatal(d, s.Gone)
	}
}

func TestWrongPasswordKeepsPAMsWords(t *testing.T) {
	s := screen(t, two...)
	press(s, "x\r")
	s.Heard("secret Password:")
	s.Heard("failed Authentication failure")
	if !s.bad || s.message != languages["vi"].Wrong {
		t.Fatal(s.message)
	}
	press(s, "x\r")
	s.Heard("error The account is locked")
	s.Heard("failed Authentication failure")
	if s.message != "The account is locked" {
		t.Fatal(s.message)
	}
	press(s, "x\r")
	s.Lost()
	if s.message != languages["vi"].NoAnswer || s.kept != nil {
		t.Fatal(s.message)
	}
}

func TestButtons(t *testing.T) {
	s := screen(t, two...)
	s.CanRetry = true
	if press(s, "\t\r"); s.user() != "an" || s.session() != "niri" || s.at != 0 {
		t.Fatal(s.user(), s.session(), s.at)
	}
	if d := press(s, "a\t\t\t\t\t\r"); !d.Open || d.Session != SafeSession {
		t.Fatal(d)
	}
	s.Lost()
	if d := press(s, "a\t\t\t\t\t\t\r"); d.Session != LogSession {
		t.Fatal(d)
	}
	s.Heard("secret Password:")
	s.Heard("log one")
	s.Heard("log two")
	if s.Heard("done log"); !s.reading || s.Gone || len(s.log) != 2 {
		t.Fatal(s.reading, s.Gone, s.log)
	}
	if press(s, "\x1b"); s.reading {
		t.Fatal("still reading")
	}
	if d := press(s, "\x1b[Z\r"); d.Power != "PowerOff" {
		t.Fatal(d)
	}
	if d := press(s, "\x1b[A\x1b[D\r"); d.Retry != true {
		t.Fatal(d)
	}
}

func TestOtherUser(t *testing.T) {
	s := screen(t)
	if d := press(s, "chi\r"); d.Open || s.user() != "chi" {
		t.Fatal(d, s.user())
	}
	if d := press(s, "mk\r"); !d.Open || d.User != "chi" {
		t.Fatal(d)
	}
	s.Heard("secret Password:")
	if s.Heard("failed unknown user"); !s.naming {
		t.Fatal("the name cannot be typed again")
	}
}

func TestParse(t *testing.T) {
	got, rest := Parse([]byte("a\xe1\xba"))
	if len(got) != 1 || string(rest) != "\xe1\xba" {
		t.Fatal(got, rest)
	}
	got, rest = Parse(append(rest, 0xad, 27, '[', '1', '1', '~', 27, '[', '[', 'A', 127, 21, 1))
	want := []Event{{Char, 'ậ'}, {Key: Erase}, {Key: Clear}}
	if !reflect.DeepEqual(got, want) || rest != nil {
		t.Fatal(got, rest)
	}
}

func TestDrawFitsEverySize(t *testing.T) {
	for _, size := range [][2]int{{640, 480}, {1280, 800}, {3840, 2160}, {320, 200}} {
		s := screen(t, two...)
		s.CanRetry, s.Reason, s.message = true, "the sign-in screen stopped", strings.Repeat("dài ", 200)
		press(s, strings.Repeat("ế", 100))
		c := &face.Canvas{Pix: make([]byte, size[0]*size[1]*4), Pitch: size[0] * 4, Width: size[0], Height: size[1]}
		s.Draw(c)
		if out := os.Getenv("RESCUE_SHOT"); out != "" && size[0] == 1280 {
			if err := os.WriteFile(out, c.Pix, 0o600); err != nil {
				t.Fatal(err)
			}
		}
	}
}

func FuzzPress(f *testing.F) {
	f.Add([]byte("a\t\r\x1b[A\x1b\x7f"), "secret x\nask y\nlog z\ndone 1")
	f.Fuzz(func(t *testing.T, keys []byte, lines string) {
		s := screen(t, two...)
		heard := strings.Split(lines, "\n")
		events, _ := Parse(keys)
		for i, e := range events {
			s.Press(e)
			s.Heard(heard[i%len(heard)])
		}
	})
}

func TestAQuestionThatShowsTypingWaitsForTheUser(t *testing.T) {
	s := screen(t, two...)
	if d := press(s, "mật khẩu\r"); !d.Open {
		t.Fatal(d)
	}
	if d := s.Heard("ask Token code:"); d.Send != nil || s.hidden || s.prompt != "Token code:" {
		t.Fatal("the password went to a question that shows typing", sent(d), s.hidden, s.prompt)
	}
	if got := sent(press(s, "123\r")); got != "123\n" {
		t.Fatalf("%q", got)
	}
	if got := sent(s.Heard("secret Password:")); got != "mật khẩu\n" {
		t.Fatalf("%q", got)
	}
	if s.kept != nil {
		t.Fatal("the password is still here")
	}
}
