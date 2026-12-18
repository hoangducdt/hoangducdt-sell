package names

import (
	"errors"
	"strings"
	"testing"
)

func TestCheck(t *testing.T) {
	for _, ok := range []string{"a.txt", "Báo cáo 2026.docx", "照片.jpg", ".hidden", ".~lock.report.odt#", "COM10.txt",
		"console.log", "LPT", "a b", "x.y.z", "#tag%20.md", strings.Repeat("a", 255)} {
		if err := Check(ok); err != nil {
			t.Errorf("%q refused: %v", ok, err)
		}
	}
	for _, bad := range []string{"", ".", "..", "a:b", "a|b", `a\b`, "a?", "a*", `a"b`, "a<b", "a>b", " lead", "trail ",
		"dot.", "~$report.docx", "x_vti_y", ".lock", "Desktop.ini", "CON", "con.txt", "Aux.tar.gz", "COM1", "lpt9.log",
		"nul", "tab\there", strings.Repeat("a", 256), "\xff\xfe"} {
		if err := Check(bad); !errors.Is(err, ErrInvalid) {
			t.Errorf("%q accepted", bad)
		}
	}
}

func TestSame(t *testing.T) {
	if !Same("Report.DOCX", "report.docx") || !Same("Ảnh.JPG", "ảnh.jpg") || Same("a", "b") {
		t.Fatal("OneDrive ignores case")
	}
}
