package queue

import (
	"fmt"
	"testing"

	"sell-onedrive/internal/store"
)

// audit 6.159.10 P5-3: each transfer started read the whole queue again — a round of n transfers read n²
// rows. The queue is read when the round starts and again only when what it held runs out or something
// that waited may go; each transfer is read fresh when it starts.
func TestRunDoesNotReloadQueuePerTransfer(t *testing.T) {
	e := setup(t)
	const n = 2000
	_ = e.st.Update(ctx, func(tx *store.Tx) error {
		for i := 0; i < n; i++ { // (items gone meanwhile: each is done at once)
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
