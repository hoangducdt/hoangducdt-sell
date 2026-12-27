package desk

import (
	"reflect"
	"testing"
	"time"
)

func same(t *testing.T, what string, got []Action, want ...Action) {
	t.Helper()
	if len(got) != len(want) || len(got) > 0 && !reflect.DeepEqual(got, want) {
		t.Fatalf("%s: %v, want %v", what, got, want)
	}
}

var t0 = time.Unix(100, 0)

func TestSignInAndSwitch(t *testing.T) {
	d := New()
	same(t, "boot", d.Need(), StartGreeter, WaitForDrawing)
	same(t, "asked again", d.Need())
	d.Drawn()
	d.Opened(Login{ID: "1", User: "an", VT: 7}, t0)
	same(t, "session in front", d.Front("1"), StopGreeter)
	same(t, "the greeter's own session", d.Front("c1"))
	same(t, "switch user", d.Need(), StartGreeter, WaitForDrawing)
	d.Drawn()
	d.Opened(Login{ID: "2", User: "binh", VT: 8}, t0)
	same(t, "second", d.Front("2"), StopGreeter)
	same(t, "a session behind closes", d.Closed("1", 8, t0.Add(time.Hour)))
	same(t, "the one in front closes", d.Closed("2", 8, t0.Add(time.Hour)), StartGreeter, WaitForDrawing)
	if d.Ended != "" || d.Phase != Starting {
		t.Fatal(d.Ended, d.Phase)
	}
}

func TestLastSessionClosesBehindAConsole(t *testing.T) {
	d := New()
	d.Opened(Login{ID: "1", VT: 7}, t0)
	same(t, "closed", d.Closed("1", 3, t0.Add(time.Hour)), StartGreeter, WaitForDrawing)
}

func TestShortSessionIsReported(t *testing.T) {
	d := New()
	d.Opened(Login{ID: "1", User: "an", VT: 7}, t0)
	d.Front("1")
	d.Closed("1", 7, t0.Add(2*time.Second))
	if d.Ended != "an" {
		t.Fatal(d.Ended)
	}
	d.Opened(Login{ID: "2", User: "an", VT: 7}, t0)
	d.Front("2")
	if d.Ended != "" {
		t.Fatal("kept")
	}
}

func TestFailuresLeadToRescueAndBack(t *testing.T) {
	d := New()
	d.Need()
	first := d.Wait
	same(t, "too slow", d.TimedOut(first), StopGreeter, StartGreeter, WaitForDrawing)
	same(t, "an old timer", d.TimedOut(first))
	if d.Mode() != Full {
		t.Fatal(d.Mode())
	}
	d.Drawn()
	d.Broken("died")
	if d.Mode() != Basic {
		t.Fatal(d.Mode())
	}
	d.Drawn()
	same(t, "third", d.Broken("died"), StopGreeter, StartRescue, WaitForRescue)
	same(t, "the greeter's late goodbye", d.Broken("died"))
	same(t, "asked during rescue", d.Need())
	same(t, "rescue did not start", d.RescueFailed(d.Wait), StartGreeter, WaitForDrawing)
	same(t, "and again", d.Broken("died"), StopGreeter, StartRescue, WaitForRescue)
	d.Opened(Login{ID: "1", VT: 7}, t0)
	same(t, "signed in from rescue", d.Front("1"), StopRescue)
	if d.Fails != 0 || d.Reason != "" {
		t.Fatal(d.Fails, d.Reason)
	}
}

func TestAnAnswerFromPAMClearsFailures(t *testing.T) {
	d := New()
	d.Need()
	d.Broken("x")
	d.Answered()
	if d.Fails != 1 {
		t.Fatal("before drawing")
	}
	d.Drawn()
	d.Answered()
	if d.Fails != 0 {
		t.Fatal(d.Fails)
	}
}

func TestRetryFromRescue(t *testing.T) {
	d := New()
	d.Need()
	same(t, "not in rescue", d.Retry())
	for range rescueAfter {
		d.Broken("x")
	}
	same(t, "retry", d.Retry(), StopRescue, StartGreeter, WaitForDrawing)
	if d.Mode() != Full || d.Phase != Starting || d.Reason != "" {
		t.Fatal(d.Mode(), d.Phase, d.Reason)
	}
}

func TestAServiceThatComesBack(t *testing.T) {
	same(t, "nobody is in", New().Resume(3), StopGreeter, StartGreeter, WaitForDrawing)
	d := New()
	d.Opened(Login{ID: "1", VT: 7}, t0)
	same(t, "somebody works", d.Resume(7), StopGreeter)
	same(t, "the sign-in screen was in front", d.Resume(SignInVT), StopGreeter, StartGreeter, WaitForDrawing)
}

func TestASessionEndsAfterTheScreenMovedToTheGreeter(t *testing.T) {
	d := New()
	d.Opened(Login{ID: "1", VT: 7}, t0)
	d.Opened(Login{ID: "2", VT: 8}, t0)
	same(t, "closed", d.Closed("2", SignInVT, t0.Add(time.Hour)), StartGreeter, WaitForDrawing)
}
