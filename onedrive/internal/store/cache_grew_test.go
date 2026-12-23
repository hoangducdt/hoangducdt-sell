package store

import (
	"context"
	"path/filepath"
	"testing"
)

func TestCacheGrewCountsNewBlocksOnly(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	c := &CacheFile{DriveID: "d", ID: "f", CTag: "c", Size: 1 << 20}
	for i := int64(0); i < 10; i++ {
		c.Set(i)
		if err := s.Update(context.Background(), func(tx *Tx) error { return tx.PutCache(c) }); err != nil {
			t.Fatal(err)
		}
	}
	if n := s.CacheGrew(); n != 10 {
		t.Fatalf("10 blocks saved one by one count as %d", n)
	}
}
