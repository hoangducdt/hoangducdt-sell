// Package delta brings the store up to date with the cloud through the drive's changes, one scope at a time:
// the user's drive ("me") and every folder shared with them that they added to it ("shared:<itemID>").
// Each page is applied in one transaction together with the link to the next page, so a crash resumes
// where it stopped. Rules (docs/6.159.1-onedrive-design.md, section 4): "too old" (410) means enumerate again, not
// "everything was deleted"; a deletion or a change in the cloud never overwrites a local change; IDs are
// normalised; OneNote notebooks and malware are skipped.
package delta

import (
	"context"
	"errors"
	"fmt"
	"time"

	"sell-onedrive/internal/remote"
	"sell-onedrive/internal/store"
)

// MeScope is the user's own drive.
const MeScope = "me"

// SharedScope is the key of a shared folder's scope.
func SharedScope(itemID string) string { return "shared:" + itemID }

// Stats counts what one Sync did.
type Stats struct {
	Pages, Added, Updated, Deleted int
	Kept                           int // deleted in the cloud but changed here: kept as local-only items
	Conflicts                      int // changed in both places
	Skipped                        int // notebooks, malware
	Resyncs                        int // 410 Gone answered, enumerated again
}

// Change is one item the sync changed, for the file system to drop what the kernel cached about it.
type Change struct {
	Ino                   uint64
	OldParentDrive        string // where it was ("" when it is new)
	OldParentID, OldName  string
	ParentDrive, ParentID string // where it is now ("" when it is gone)
	Name                  string
	Content               bool // its content changed
}

// Syncer runs delta syncs. Not for concurrent use: one daemon, one Syncer.
type Syncer struct {
	G remote.Drive
	S *store.Store
	// OnCommit, if set, gets the changes of each page after its transaction committed (never inside it:
	// telling the kernel can make it call back into the file system, which reads the store).
	OnCommit func([]Change)

	pending []Change
}

// maxResyncs: 410 again and again in one Sync means something else is wrong.
const maxResyncs = 3

// Sync syncs every scope, "me" first; shared folders found on the way are synced in the same call.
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
		return err // (a shared scope removed by the sync of "me": nothing to do)
	}
	restart := func() error { // a new full enumeration: items it does not report are gone, once it ends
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
			cur, err := tx.GetScope(key) // (the "me" root may have filled DriveID earlier in this run)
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
		if ri.Deleted && sc.Key == MeScope { // in the recycle bin: listed, to bring back (6.159.11.6)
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
	if sc.Key != MeScope && id == sc.ItemID { // the shared folder itself: its parent is outside the scope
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
		} else if sc.Key != MeScope { // a shared folder inherits the pin of its link in "me"
			parentPinned, err = y.linkPinned(tx, sc)
			if err != nil {
				return err
			}
		}
		it.Pinned = parentPinned // a pinned folder pins what appears in it
		if it.Pinned && !it.Dir {
			if err := tx.Enqueue(drive, id, "download"); err != nil {
				return err
			}
		}
		st.Added++
		if err := tx.Put(it); err != nil {
			return err
		}
		// what came in it before it did (an earlier page: no folder to inherit from then) — audit 6.160.8 R1-22
		if it.Pinned && it.Dir {
			files, err := tx.SetPinned(drive, id, true)
			if err != nil {
				return err
			}
			for _, f := range files {
				if !f.Dirty && !f.Orphan && !f.IsLocal() && f.Content != store.Available { // (not only here, not whole)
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
	if cur.LocalMeta { // renamed / moved here and not sent yet: the local name and place win
		it.Name, it.ParentDrive, it.ParentID = cur.Name, cur.ParentDrive, cur.ParentID
	}
	changed := !it.Dir && contentChanged(cur, it)
	switch {
	case cur.Dirty && changed:
		// changed here and there: keep the local copy and the base it was made from; 6.159.5 keeps both
		it.ETag, it.CTag, it.QuickXor, it.Size, it.MTime = cur.ETag, cur.CTag, cur.QuickXor, cur.Size, cur.MTime
		it.Conflict = true
		st.Conflicts++
	case changed:
		if it.Content != store.Online { // the copy here is stale
			it.Content = store.Online
		}
		if it.Pinned {
			if err := tx.Enqueue(drive, id, "download"); err != nil {
				return err
			}
		}
		st.Updated++
	default:
		if cur.Dirty { // (the size and the time are those of the change here, not sent yet)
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

// showName is the name the item shows under: its own, or the drive's distinct one when the folder has
// another of that name (a drive that allows it). Kept once given: a name does not change because the other
// one went away. The distinct name is checked like any other (audit 6.160.8 R1-10): another item may bear it
// for real ("a (ID).txt"); taken, the ID goes on again.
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

// takenBy: another item in it's folder shows under name.
func (y *Syncer) takenBy(tx *store.Tx, it *store.Item, name string) (bool, error) {
	same, err := tx.NamedIn(it.ParentDrive, it.ParentID, name)
	if err != nil {
		return false, err
	}
	for _, s := range same {
		if s.ID != it.ID && !s.LocalDeleted && !s.IsLocal() { // (one made here meets it when it is uploaded)
			return true, nil
		}
	}
	return false, nil
}

// contentChanged compares hashes, then content tags (cTag does not change on rename / move). The hash
// first: a version restored on OneDrive has new content under the same cTag (6.159.11.5).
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

// remove deletes an item that is gone from the cloud, with everything under it (Personal reports a deleted
// folder, not its children). Anything changed here is kept as a local-only item, with the folders leading
// to it; it reports whether something was kept.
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
		if k.Scope != cur.Scope { // the contents of a shared folder go with its scope below
			continue
		}
		if keep, err := y.remove(tx, k.DriveID, k.ID, st); err != nil {
			return false, err
		} else if keep {
			kept = true
		}
	}
	if cur.RemoteID != "" { // a shared folder's link: the whole shared scope goes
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
		kind := store.KindUpload // made again in the cloud by the queue: a folder first, then what is in it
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

// dropScope forgets a shared scope and whatever of it is left.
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

// sweep ends a full enumeration: what it did not report is gone from the cloud (local changes kept).
func (y *Syncer) sweep(tx *store.Tx, sc *store.Scope, st *Stats) error {
	gone, err := tx.NotSeen(sc.Key, sc.Gen)
	if err != nil {
		return err
	}
	for _, it := range gone {
		if it.Orphan || it.IsLocal() { // local-only: the cloud never reported it
			continue
		}
		if _, err := y.remove(tx, it.DriveID, it.ID, st); err != nil {
			return err
		}
	}
	return nil
}
