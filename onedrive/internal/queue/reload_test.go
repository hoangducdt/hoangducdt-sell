package queue

import (
	"fmt"
	"testing"

	"sell-onedrive/internal/store"
)

func TestRunDoesNotReloadQueuePerTransfer(t *testing.T) {
	e := setup(t)
	const n = 2000
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		for i := 0; i < n; i++ {
			if err := tx.Enqueue("0a1b2c3d4e5f6071", fmt.Sprintf("0a1b2c3d4e5f6071!gone%d", i), store.KindDownload); err != nil {
				return err
			}
		}
		return nil
	})
	e.run(t)
	var left []store.Transfer
	_ = e.st.View(ctx, func(tx *store.Tx) (err error) { left, err = tx.Queue(); return })
	if len(left) != 0 {
		t.Fatalf("%d left", len(left))
	}
	if e.r.queueReads > n/20 {
		t.Fatalf("the queue read %d times for %d transfers", e.r.queueReads, n)
	}
}
