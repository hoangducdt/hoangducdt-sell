package remote_test

import (
	"go/parser"
	"go/token"
	"path/filepath"
	"strings"
	"testing"
)

// The parts every provider shares must not learn of one again: no Graph, no Microsoft sign-in, no
// QuickXorHash, no HTTP of their own (6.160.1). Tests may: they run on the fake Graph.
func TestSharedPartsKnowNoProvider(t *testing.T) {
	banned := []string{"net/http", "sell-onedrive/internal/graph", "sell-onedrive/internal/auth", "sell-onedrive/internal/quickxor"}
	for _, pkg := range []string{"remote", "delta", "queue", "content", "daemon", "fusefs", "store", "ipc"} {
		files, err := filepath.Glob("../" + pkg + "/*.go")
		if err != nil || len(files) == 0 {
			t.Fatalf("%s: %v, no files", pkg, err)
		}
		for _, f := range files {
			if strings.HasSuffix(f, "_test.go") {
				continue
			}
			src, err := parser.ParseFile(token.NewFileSet(), f, nil, parser.ImportsOnly)
			if err != nil {
				t.Fatal(err)
			}
			for _, im := range src.Imports {
				for _, b := range banned {
					if strings.Trim(im.Path.Value, `"`) == b {
						t.Errorf("%s imports %s", f, b)
					}
				}
			}
		}
	}
}
