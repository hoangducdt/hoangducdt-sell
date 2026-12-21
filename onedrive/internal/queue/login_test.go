package queue

import (
	"context"
	"testing"
	"time"

	"sell-onedrive/internal/auth"
	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/store"
)

type signedOut struct{}

func (signedOut) Token(context.Context) (string, error) { return "", auth.ErrNeedLogin }
func (signedOut) Invalidate(string)                     {}

func TestNeedLoginStopsRunWithoutBackoff(t *testing.T) {
	e := setup(t)
	e.sync(t)
	it := e.newFile(t, n(e.d.RootID), "a.txt", "A")
	e.r.G = graph.New(graph.Options{BaseURL: e.srv.GraphURL(), Token: signedOut{}, NetRetries: -1, MaxRetries: 1, BaseDelay: time.Millisecond})
	st, err := e.r.Run(ctx)
	if st.Failed != 0 || err == nil {
		t.Fatalf("%+v %v: stopped, nothing failed", st, err)
	}
	var q []store.Transfer
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { q, err = tx.Queue(); return })
	for _, tr := range q {
		if tr.ItemID == it.ID && (tr.Attempts != 0 || tr.NextTry != 0) {
			t.Fatalf("%+v: backed off", tr)
		}
	}
}
