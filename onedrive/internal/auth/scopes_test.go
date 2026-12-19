package auth

import "testing"

// audit 6.159.10 F-R2-12: User.Read was asked and never used (the daemon asks only for /me/drive): no
// permission more than it needs.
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
