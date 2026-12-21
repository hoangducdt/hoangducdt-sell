package auth

import "testing"

func TestScopesOnlyWhatIsUsed(t *testing.T) {
	want := map[string]bool{"Files.ReadWrite": true, "Files.ReadWrite.All": true, "offline_access": true}
	if len(Scopes) != len(want) {
		t.Fatalf("%v", Scopes)
	}
	for _, s := range Scopes {
		if !want[s] {
			t.Fatalf("%s asked", s)
		}
	}
}
