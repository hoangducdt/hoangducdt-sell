package paths

import "testing"

func TestEncodeLikeGLibAndBack(t *testing.T) {
	in := "/!\"#$%&'()*+,-.0:;<=>?@A[\\]^_`a{|}~ \n\xff"
	want := "/!%22%23$%25&'()*+,-.0:%3B%3C=%3E%3F@A%5B%5C%5D%5E_%60a%7B%7C%7D~%20%0A%FF"
	if got := Encode(in); got != want {
		t.Fatal(got)
	}
	if back, err := Decode(want); err != nil || back != in {
		t.Fatalf("%q %v", back, err)
	}
	for _, s := range []string{"", "a", "%2", "/%", "/%zz", "/%00", "~/x"} {
		if p, err := Decode(s); err == nil {
			t.Errorf("%q taken as %q", s, p)
		}
	}
	if p, _ := Decode("/a/../b//c/"); p != "/b/c" {
		t.Fatal(p)
	}
}

func TestShownHidesControlAndDirectionTricks(t *testing.T) {
	if got := Shown("a\nb\xff\u202Egpj.exe é"); got != "a\uFFFDb\uFFFD\uFFFDgpj.exe é" {
		t.Fatalf("%q", got)
	}
}

func TestSplitExt(t *testing.T) {
	for in, want := range map[string][2]string{"a.txt": {"a", ".txt"}, ".bashrc": {".bashrc", ""}, "a.tar.gz": {"a", ".tar.gz"}, ".tar.gz": {".tar", ".gz"}, "a": {"a", ""}} {
		if b, e := SplitExt(in); b != want[0] || e != want[1] {
			t.Errorf("%s: %q %q", in, b, e)
		}
	}
}
