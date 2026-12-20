// Package names checks file names against what OneDrive accepts (docs/6.159.1-onedrive-design.md, trap 7),
// so a name it would refuse is refused when the file is made here (EINVAL), not hours later by the upload.
package names

import (
	"errors"
	"strings"
	"unicode/utf8"
)

// ErrInvalid: OneDrive does not accept the name.
var ErrInvalid = errors.New("names: OneDrive does not accept this name")

var reserved = map[string]bool{"CON": true, "PRN": true, "AUX": true, "NUL": true}

func init() {
	for _, p := range []string{"COM", "LPT"} {
		for d := '0'; d <= '9'; d++ {
			reserved[p+string(d)] = true
		}
	}
}

// Check returns nil when OneDrive accepts name, else an error wrapping ErrInvalid that says why.
func Check(name string) error {
	bad := func(why string) error { return errors.Join(ErrInvalid, errors.New(why)) }
	switch {
	case name == "" || name == "." || name == "..":
		return bad("empty")
	case !utf8.ValidString(name):
		return bad("not UTF-8")
	case len(name) > 255:
		return bad("longer than 255 bytes")
	case strings.ContainsAny(name, `<>:"|?*/\`):
		return bad(`contains one of < > : " | ? * / \`)
	case strings.IndexFunc(name, func(r rune) bool { return r < 0x20 }) >= 0:
		return bad("contains a control character")
	case strings.TrimSpace(name) != name:
		return bad("starts or ends with a space")
	case strings.HasSuffix(name, "."):
		return bad("ends with a dot")
	case strings.HasPrefix(name, "~$"):
		return bad(`starts with ~$`)
	case strings.Contains(strings.ToLower(name), "_vti_"):
		return bad("contains _vti_")
	case strings.EqualFold(name, ".lock") || strings.EqualFold(name, "desktop.ini"):
		return bad("reserved name")
	}
	base, _, _ := strings.Cut(name, ".")
	if reserved[strings.ToUpper(strings.TrimSpace(base))] {
		return bad("reserved device name")
	}
	return nil
}

// OneDrive is these rules as a remote.Names.
type OneDrive struct{}

func (OneDrive) Check(name string) error        { return Check(name) }
func (OneDrive) Same(a, b string) bool          { return Same(a, b) }
func (OneDrive) Distinct(name, _ string) string { return name } // (it never has two)

// Same reports whether OneDrive sees two names as one (it ignores case).
func Same(a, b string) bool { return strings.EqualFold(a, b) }
