package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestED2KHandoff(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("PATH", dir)
	t.Setenv("RESULT", filepath.Join(dir, "result"))
	link := "ed2k://|file|fixture.txt|4|0123456789abcdef0123456789abcdef|/"
	if err := handoff(order{URL: link}); err == nil || err.Error() != "amule" {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "ed2k"), []byte("#!/bin/sh\nprintf '%s' \"$1\" > \"$RESULT\"\n"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := handoff(order{URL: link}); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(os.Getenv("RESULT"))
	if err != nil || string(data) != link {
		t.Fatal(err, string(data))
	}
	full := link[:len(link)-1] + "h=ABCDEF|/|sources,1.2.3.4:4662|/"
	if err := handoff(order{URL: full}); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"ed2k://|server|test|1234|/", "ed2k://|file|..|4|0123456789abcdef0123456789abcdef|/", "ed2k://|file|a%0ab|4|0123456789abcdef0123456789abcdef|/"} {
		if handoff(order{URL: bad}) == nil {
			t.Fatal(bad)
		}
	}
}
