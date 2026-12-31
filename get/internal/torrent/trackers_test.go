package torrent

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"
)

func TestTrackerListsKeepOnlyAnnounceLinksOnce(t *testing.T) {
	got := ParseTrackers("udp://a:1/announce\n\nhttps://b/announce http://c\nfile:///x\nudp://a:1/announce\nwss://d/x\nmagnet:?x\nudp:///nohost\n")
	want := []string{"udp://a:1/announce", "https://b/announce", "http://c", "wss://d/x"}
	if !slices.Equal(got, want) {
		t.Fatalf("%v", got)
	}
}

func TestTrackerListsRefreshFromTheirSourcesAndMergeWithOwnOnes(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.URL.Path == "/bad" {
			http.Error(w, "", 500)
			return
		}
		w.Write([]byte("udp://web:1/announce\nhttp://shared/announce\n"))
	}))
	defer srv.Close()
	l := &Lists{Dir: t.TempDir(), Client: srv.Client()}
	sources := []string{srv.URL + "/good", srv.URL + "/bad"}
	if !l.Due(sources, time.Now()) {
		t.Fatal("an empty cache must be due")
	}
	l.Refresh(context.Background(), sources)
	if l.Due(sources, time.Now()) || !l.Due(sources, time.Now().Add(25*time.Hour)) {
		t.Fatal("refresh is not once a day")
	}
	merged := l.Merged(sources, []string{"http://shared/announce", "udp://own:2"})
	if !slices.Equal(merged, []string{"udp://web:1/announce", "http://shared/announce", "udp://own:2"}) {
		t.Fatalf("%v", merged)
	}
	if got := l.Merged(nil, []string{"udp://own:2"}); !slices.Equal(got, []string{"udp://own:2"}) {
		t.Fatalf("turned-off web lists still used: %v", got)
	}
	l.Refresh(context.Background(), sources[1:])
	if got := l.Merged(sources, nil); len(got) != 2 {
		t.Fatalf("a failing source wiped the cache: %v", got)
	}
	files, _ := filepath.Glob(filepath.Join(l.Dir, "*"))
	for _, f := range files {
		if st, _ := os.Stat(f); st.Mode().Perm()&0o077 != 0 {
			t.Fatalf("%s readable by others", f)
		}
	}
}
