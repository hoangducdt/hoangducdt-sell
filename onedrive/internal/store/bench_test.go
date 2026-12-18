package store

import (
	"fmt"
	"path/filepath"
	"testing"
)

// a drive the size of a real one (≈ 300 000 files in 15 000 folders), for the per-operation costs the
// file system pays: lookup by name, attributes by inode, cache record.
func bigStore(b *testing.B) *Store {
	b.Helper()
	s, err := Open(filepath.Join(b.TempDir(), "db"))
	if err != nil {
		b.Fatal(err)
	}
	b.Cleanup(func() { s.Close() })
	err = s.Update(ctx, func(tx *Tx) error {
		if err := tx.Put(&Item{DriveID: "d", ID: "root", Name: "root", Dir: true, Scope: "me", Inode: RootInode}); err != nil {
			return err
		}
		for f := range 15000 {
			dir := fmt.Sprintf("d%d", f)
			if err := tx.Put(&Item{DriveID: "d", ID: dir, ParentDrive: "d", ParentID: "root", Name: dir, Dir: true, Scope: "me"}); err != nil {
				return err
			}
			for i := range 20 {
				if err := tx.Put(&Item{DriveID: "d", ID: fmt.Sprintf("%s-%d", dir, i), ParentDrive: "d", ParentID: dir,
					Name: fmt.Sprintf("file %d.jpg", i), Size: 1 << 20, Scope: "me"}); err != nil {
					return err
				}
			}
		}
		return nil
	})
	if err != nil {
		b.Fatal(err)
	}
	return s
}

func BenchmarkLookupGetattr(b *testing.B) {
	s := bigStore(b)
	b.ResetTimer()
	i := 0
	for b.Loop() {
		dir := fmt.Sprintf("d%d", i%15000)
		i++
		_ = s.Update(ctx, func(tx *Tx) error {
			it, err := tx.Child("d", dir, "file 7.jpg")
			if err != nil || it == nil {
				b.Fatal("lookup", err)
			}
			_, err = tx.ByInode(it.Inode)
			return err
		})
		_ = s.Update(ctx, func(tx *Tx) error {
			_, err := tx.GetCache("d", dir+"-7")
			return err
		})
	}
}

// what 16 FUSE threads do at once (ls -R, a file manager): lookups in parallel, as read transactions.
func BenchmarkParallelLookups(b *testing.B) {
	s := bigStore(b)
	b.SetParallelism(2) // ×GOMAXPROCS goroutines
	b.ResetTimer()
	b.RunParallel(func(pb *testing.PB) {
		i := 0
		for pb.Next() {
			dir := fmt.Sprintf("d%d", i%15000)
			i++
			if err := s.View(ctx, func(tx *Tx) error {
				it, err := tx.Child("d", dir, "file 7.jpg")
				if err == nil && it == nil {
					err = fmt.Errorf("lookup %s", dir)
				}
				return err
			}); err != nil {
				b.Error(err)
				return
			}
		}
	})
}

// one folder with 50 000 files (a camera roll): a lookup by name must not walk the folder.
func BenchmarkLookupInBigFolder(b *testing.B) {
	s, err := Open(filepath.Join(b.TempDir(), "db"))
	if err != nil {
		b.Fatal(err)
	}
	defer s.Close()
	_ = s.Update(ctx, func(tx *Tx) error {
		for i := range 50000 {
			if err := tx.Put(&Item{DriveID: "d", ID: fmt.Sprint(i), ParentDrive: "d", ParentID: "photos",
				Name: fmt.Sprintf("IMG_%05d.jpg", i), Scope: "me"}); err != nil {
				return err
			}
		}
		return nil
	})
	b.ResetTimer()
	i := 0
	for b.Loop() {
		name := fmt.Sprintf("IMG_%05d.jpg", (i*7919)%50000)
		i++
		_ = s.View(ctx, func(tx *Tx) error {
			it, err := tx.Child("d", "photos", name)
			if err != nil || it == nil {
				b.Fatal("lookup", name, err)
			}
			return nil
		})
	}
}
