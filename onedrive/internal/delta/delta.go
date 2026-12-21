package delta

import (
	"context"
	"errors"
	"fmt"
	"time"

	"sell-onedrive/internal/remote"
	"sell-onedrive/internal/store"
)

const MeScope = "me"

func SharedScope(itemID string) string { return "shared:" + itemID }

type Stats struct {
	Pages, Added, Updated, Deleted int
	Kept                           int
	Conflicts                      int
	Skipped                        int
	Resyncs                        int
}

type Change struct {
	Ino                   uint64
	OldParentDrive        string
	OldParentID, OldName  string
	ParentDrive, ParentID string
	Name                  string
	Content               bool
}

type Syncer struct {
	G        remote.Drive
	S        *store.Store
	OnCommit func([]Change)

	pending []Change
}

const maxResyncs = 3

func (y *Syncer) Sync(ctx context.Context) (Stats, error) {
	var st Stats
	done := map[string]bool{}
	if err := y.S.Update(ctx, func(tx *store.Tx) error {
		if sc, err := tx.GetScope(MeScope); err != nil || sc != nil {
			return err
		}
		return tx.PutScope(&store.Scope{Key: MeScope})
	}); err != nil {
		return st, err
	}
	for {
		var keys []string
		if err := y.S.Update(ctx, func(tx *store.Tx) (err error) { keys, err = tx.Scopes(); return }); err != nil {
			return st, err
		}
		next := ""
		for _, k := range keys {
			if !done[k] {
				next = k
				break
			}
		}
		if next == "" {
			return st, nil
		}
		done[next] = true
		if err := y.syncScope(ctx, next, &st); err != nil {
			return st, fmt.Errorf("delta %s: %w", next, err)
		}
	}
}

func (y *Syncer) syncScope(ctx context.Context, key string, st *Stats) error {
	var sc *store.Scope
	if err := y.S.Update(ctx, func(tx *store.Tx) (err error) { sc, err = tx.GetScope(key); return }); err != nil || sc == nil {
		return err
	}
	restart := func() error {
		sc.DeltaLink, sc.Cursor, sc.Enumerating = "", "", true
		sc.Gen++
		return y.S.Update(ctx, func(tx *store.Tx) error { return tx.PutScope(sc) })
	}
	scope := func() remote.Scope { return remote.Scope{DriveID: sc.DriveID, ItemID: sc.ItemID} }
	link := sc.Cursor
	if link == "" {
		link = sc.DeltaLink
	}
	if link == "" {
		if err := restart(); err != nil {
			return err
		}
	}
	resyncs := 0
	for {
		page, err := y.G.Changes(ctx, scope(), link)
		if errors.Is(err, remote.ErrResync) {
			if resyncs++; resyncs > maxResyncs {
				return fmt.Errorf("410 Gone %d times in a row: %w", resyncs, err)
			}
			st.Resyncs++
			if err := restart(); err != nil {
				return err
			}
			link = ""
			continue
		}
		if err != nil {
			return err
		}
		st.Pages++
		y.pending = y.pending[:0]
		err = y.S.Update(ctx, func(tx *store.Tx) error {
			cur, err := tx.GetScope(key)
			if err != nil || cur == nil {
				return errors.Join(err, errors.New("scope vanished"))
			}
			*sc = *cur
			for i := range page.Items {
				if err := y.apply(tx, sc, &page.Items[i], st); err != nil {
					return err
				}
			}
			if page.Next != "" {
				sc.Cursor = page.Next
			} else {
				sc.Cursor, sc.DeltaLink = "", page.Final
				if sc.Enumerating {
					if err := y.sweep(tx, sc, st); err != nil {
						return err
					}
					sc.Enumerating = false
				}
			}
			return tx.PutScope(sc)
		})
		if err != nil {
			return err
		}
		if y.OnCommit != nil && len(y.pending) > 0 {
			y.OnCommit(append([]Change(nil), y.pending...))
		}
		if page.Next == "" {
			return nil
		}
		link = page.Next
	}
}

func (y *Syncer) apply(tx *store.Tx, sc *store.Scope, ri *remote.Item, st *Stats) error {
	drive, id := ri.DriveID, ri.ID
	if sc.Key == MeScope && sc.DriveID == "" {
		sc.DriveID = drive
	}
	if ri.Deleted || ri.Hidden {
		if !ri.Deleted {
			st.Skipped++
		}
		if ri.Deleted && sc.Key == MeScope {
			if cur, err := tx.Get(drive, id); err != nil {
				return err
			} else if cur != nil && !cur.Orphan {
				if err := tx.AddBin(cur, tx.Path(cur), time.Now()); err != nil {
					return err
				}
			}
		}
		_, err := y.remove(tx, drive, id, st)
		return err
	}

	it := &store.Item{DriveID: drive, ID: id, ParentDrive: ri.ParentDrive, ParentID: ri.ParentID, Name: ri.Name, Size: ri.Size,
		ETag: ri.ETag, CTag: ri.CTag, QuickXor: ri.Hash, MTime: ri.MTime, Scope: sc.Key, Gen: sc.Gen, Dir: ri.Dir, ReadOnly: ri.ReadOnly}
	if sc.Key != MeScope && id == sc.ItemID {
		it.ParentDrive, it.ParentID = "", ""
	}
	if ri.Root && sc.Key == MeScope {
		it.Inode = store.RootInode
	}
	if ri.Link.ID != "" {
		it.RemoteDrive, it.RemoteID = ri.Link.DriveID, ri.Link.ID
		key := SharedScope(it.RemoteID)
		if s, err := tx.GetScope(key); err != nil {
			return err
		} else if s == nil && it.RemoteDrive != "" {
			if err := tx.PutScope(&store.Scope{Key: key, DriveID: it.RemoteDrive, ItemID: it.RemoteID}); err != nil {
				return err
			}
		}
	}

	cur, err := tx.Get(drive, id)
	if err != nil {
		return err
	}
	if it.ParentID != "" && (cur == nil || !cur.LocalMeta) {
		if it.Name, err = y.showName(tx, it, cur); err != nil {
			return err
		}
	}
	if cur == nil {
		parentPinned := false
		if it.ParentID != "" {
			if p, err := tx.Get(it.ParentDrive, it.ParentID); err != nil {
				return err
			} else if p != nil {
				parentPinned = p.Pinned
			}
		} else if sc.Key != MeScope {
			parentPinned, err = y.linkPinned(tx, sc)
			if err != nil {
				return err
			}
		}
		it.Pinned = parentPinned
		if it.Pinned && !it.Dir {
			if err := tx.Enqueue(drive, id, "download"); err != nil {
				return err
			}
		}
		st.Added++
		if err := tx.Put(it); err != nil {
			return err
		}
		if it.Pinned && it.Dir {
			files, err := tx.SetPinned(drive, id, true)
			if err != nil {
				return err
			}
			for _, f := range files {
				if !f.Dirty && !f.Orphan && !f.IsLocal() && f.Content != store.Available {
					if err := tx.Enqueue(f.DriveID, f.ID, store.KindDownload); err != nil {
						return err
					}
				}
			}
		}
		y.pending = append(y.pending, Change{Ino: it.Inode, ParentDrive: it.ParentDrive, ParentID: it.ParentID, Name: it.Name})
		return nil
	}

	if it.Inode == 0 {
		it.Inode = cur.Inode
	}
	it.Content, it.Pinned, it.Dirty, it.Conflict = cur.Content, cur.Pinned, cur.Dirty, cur.Conflict
	it.LocalDeleted, it.LocalMeta = cur.LocalDeleted, cur.LocalMeta
	if cur.LocalMeta {
		it.Name, it.ParentDrive, it.ParentID = cur.Name, cur.ParentDrive, cur.ParentID
	}
	changed := !it.Dir && contentChanged(cur, it)
	switch {
	case cur.Dirty && changed:
		it.ETag, it.CTag, it.QuickXor, it.Size, it.MTime = cur.ETag, cur.CTag, cur.QuickXor, cur.Size, cur.MTime
		it.Conflict = true
		st.Conflicts++
	case changed:
		if it.Content != store.Online {
			it.Content = store.Online
		}
		if it.Pinned {
			if err := tx.Enqueue(drive, id, "download"); err != nil {
				return err
			}
		}
		st.Updated++
	default:
		if cur.Dirty {
			it.Size, it.MTime = cur.Size, cur.MTime
		}
		st.Updated++
	}
	if err := tx.Put(it); err != nil {
		return err
	}
	y.pending = append(y.pending, Change{Ino: it.Inode, OldParentDrive: cur.ParentDrive, OldParentID: cur.ParentID, OldName: cur.Name,
		ParentDrive: it.ParentDrive, ParentID: it.ParentID, Name: it.Name, Content: changed && !it.Conflict})
	return nil
}

func (y *Syncer) showName(tx *store.Tx, it, cur *store.Item) (string, error) {
	names := y.G.Names()
	if names.Distinct(it.Name, it.ID) == it.Name {
		return it.Name, nil
	}
	const steps = 4
	if cur != nil && cur.ParentID == it.ParentID && cur.Name != it.Name {
		for n, i := it.Name, 0; i < steps; i++ {
			if n = names.Distinct(n, it.ID); cur.Name == n {
				return n, nil
			}
		}
	}
	name := it.Name
	for i := 0; i < steps; i++ {
		taken, err := y.takenBy(tx, it, name)
		if err != nil || !taken {
			return name, err
		}
		name = names.Distinct(name, it.ID)
	}
	return name, nil
}

func (y *Syncer) takenBy(tx *store.Tx, it *store.Item, name string) (bool, error) {
	same, err := tx.NamedIn(it.ParentDrive, it.ParentID, name)
	if err != nil {
		return false, err
	}
	for _, s := range same {
		if s.ID != it.ID && !s.LocalDeleted && !s.IsLocal() {
			return true, nil
		}
	}
	return false, nil
}

func contentChanged(cur, next *store.Item) bool {
	if cur.QuickXor != "" && next.QuickXor != "" {
		return cur.QuickXor != next.QuickXor
	}
	if cur.CTag != "" && next.CTag != "" {
		return cur.CTag != next.CTag
	}
	return cur.Size != next.Size || !cur.MTime.Equal(next.MTime)
}

func (y *Syncer) linkPinned(tx *store.Tx, sc *store.Scope) (bool, error) {
	l, err := tx.Link(sc.DriveID, sc.ItemID)
	return l != nil && l.Pinned, err
}

func (y *Syncer) remove(tx *store.Tx, drive, id string, st *Stats) (bool, error) {
	cur, err := tx.Get(drive, id)
	if err != nil || cur == nil {
		return false, err
	}
	kept := false
	kids, err := tx.Children(drive, id)
	if err != nil {
		return false, err
	}
	for _, k := range kids {
		if k.Scope != cur.Scope {
			continue
		}
		if keep, err := y.remove(tx, k.DriveID, k.ID, st); err != nil {
			return false, err
		} else if keep {
			kept = true
		}
	}
	if cur.RemoteID != "" {
		key := SharedScope(cur.RemoteID)
		if keep, err := y.remove(tx, cur.RemoteDrive, cur.RemoteID, st); err != nil {
			return false, err
		} else if keep {
			kept = true
		}
		if !kept {
			if err := y.dropScope(tx, key, st); err != nil {
				return false, err
			}
		}
	}
	if cur.Dirty || kept {
		cur.Orphan = true
		st.Kept++
		kind := store.KindUpload
		if cur.Dir {
			kind = store.KindMkdir
		}
		if err := tx.Enqueue(drive, id, kind); err != nil {
			return false, err
		}
		return true, tx.Put(cur)
	}
	st.Deleted++
	y.pending = append(y.pending, Change{Ino: cur.Inode, OldParentDrive: cur.ParentDrive, OldParentID: cur.ParentID, OldName: cur.Name, Content: true})
	return false, tx.Delete(drive, id)
}

func (y *Syncer) dropScope(tx *store.Tx, key string, st *Stats) error {
	left, err := tx.InScope(key)
	if err != nil {
		return err
	}
	for _, it := range left {
		if _, err := y.remove(tx, it.DriveID, it.ID, st); err != nil {
			return err
		}
	}
	return tx.DeleteScope(key)
}

func (y *Syncer) sweep(tx *store.Tx, sc *store.Scope, st *Stats) error {
	gone, err := tx.NotSeen(sc.Key, sc.Gen)
	if err != nil {
		return err
	}
	for _, it := range gone {
		if it.Orphan || it.IsLocal() {
			continue
		}
		if _, err := y.remove(tx, it.DriveID, it.ID, st); err != nil {
			return err
		}
	}
	return nil
}
