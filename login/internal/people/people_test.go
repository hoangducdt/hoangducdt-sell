package people

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func tree(t *testing.T, files map[string]string) string {
	t.Helper()
	d := t.TempDir()
	for p, s := range files {
		p = filepath.Join(d, p)
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return d
}

func TestUsers(t *testing.T) {
	d := tree(t, map[string]string{
		"passwd": "root:x:0:0::/root:/bin/bash\nbinh:x:1001:1001:Bình,,,:/home/binh:/bin/zsh\nan:x:1000:1000::/home/an:/bin/bash\n" +
			"svc:x:1002:1002::/:/usr/bin/nologin\nodd:x:1003:1003::/:/bin/none\nnobody:x:65534:65534::/:/bin/bash\nbroken\n",
		"shells":   "# list\n/bin/bash\n/bin/zsh\n/usr/bin/nologin\n",
		"defs":     "UID_MIN 500\nUID_MAX 60000\n",
		"icons/an": "x",
	})
	f := Files{Passwd: d + "/passwd", Shells: d + "/shells", LoginDefs: d + "/defs", Icons: []string{d + "/none", d + "/icons"}}
	want := []User{{Name: "an", Full: "an", UID: 1000, Icon: d + "/icons/an"}, {Name: "binh", Full: "Bình", UID: 1001}}
	if got := f.Users(); !reflect.DeepEqual(got, want) {
		t.Fatalf("%+v", got)
	}
}

func TestSessions(t *testing.T) {
	d := tree(t, map[string]string{
		"own/safe.desktop":  "[Desktop Entry]\nName=Safe\nExec=x\n",
		"sys/safe.desktop":  "[Desktop Entry]\nName=Other\nExec=x\n",
		"sys/niri.desktop":  "[Desktop Entry]\nName=Niri\nExec=niri-session\n[Desktop Action a]\nName=No\n",
		"sys/gone.desktop":  "[Desktop Entry]\nName=Gone\nExec=x\nTryExec=/no/such/program\n",
		"sys/hide.desktop":  "[Desktop Entry]\nExec=x\nHidden=true\n",
		"sys/plain.desktop": "[Desktop Entry]\nExec=x\n",
	})
	want := []Session{{"safe", "Safe"}, {"niri", "Niri"}, {"plain", "plain"}}
	if got := (Files{Sessions: []string{d + "/own", d + "/sys", d + "/none"}}).List(); !reflect.DeepEqual(got, want) {
		t.Fatalf("%+v", got)
	}
}
