// Package delta brings the store up to date with the cloud through Graph's /delta, one scope at a time:
// the user's drive ("me") and every folder shared with them that they added to it ("shared:<itemID>").
// Each page is applied in one transaction together with the link to the next page, so a crash resumes
// where it stopped. Rules (docs/6.159.1-onedrive-design.md, section 4): 410 means enumerate again, not
// "everything was deleted"; a deletion or a change in the cloud never overwrites a local change; IDs are
// normalised; OneNote notebooks and malware are skipped.
package delta

import (
	"context"
	"errors"
	"fmt"
	"path"
	"strings"
	"time"

	"sell-onedrive/internal/graph"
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
	G *graph.Client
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

func startURL(sc *store.Scope) string {
	if sc.Key == MeScope {
		return graph.RootDeltaURL
	}
	return graph.SharedDeltaURL(sc.DriveID, sc.ItemID)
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
	link := sc.Cursor
	if link == "" {
		link = sc.DeltaLink
	}
	if link == "" {
		if err := restart(); err != nil {
			return err
		}
		link = startURL(sc)
	}
	resyncs := 0
	for {
		page, err := y.G.Delta(ctx, link)
		if graph.StatusOf(err) == 410 {
			if resyncs++; resyncs > maxResyncs {
				return fmt.Errorf("410 Gone %d times in a row: %w", resyncs, err)
			}
			st.Resyncs++
			if err := restart(); err != nil {
				return err
			}
			link = startURL(sc)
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
			for i := range page.Value {
				if err := y.apply(tx, sc, &page.Value[i], st); err != nil {
					return err
				}
			}
			if page.NextLink != "" {
				sc.Cursor = page.NextLink
			} else {
				sc.Cursor, sc.DeltaLink = "", page.DeltaLink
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
		if page.NextLink == "" {
			return nil
		}
		link = page.NextLink
	}
}

// skipped: items the daemon never shows (OneNote notebooks are not files; malware cannot be downloaded).
func skipped(di *graph.DriveItem) bool {
	if di.Malware != nil || (di.Package != nil && strings.EqualFold(di.Package.Type, "oneNote")) {
		return true
	}
	if di.File != nil {
		switch strings.ToLower(path.Ext(di.Name)) {
		case ".one", ".onetoc2":
			return true
		}
	}
	return false
}

func (y *Syncer) apply(tx *store.Tx, sc *store.Scope, di *graph.DriveItem, st *Stats) error {
	id := graph.NormalizeItemID(di.ID)
	drive := sc.DriveID
	if di.ParentReference != nil && di.ParentReference.DriveID != "" {
		drive = graph.NormalizeDriveID(di.ParentReference.DriveID)
	}
	if drive == "" {
		if d, _, ok := strings.Cut(id, "!"); ok {
			drive = d
		}
	}
	if sc.Key == MeScope && sc.DriveID == "" {
		sc.DriveID = drive
	}
	if di.Deleted != nil || skipped(di) {
		if skipped(di) && di.Deleted == nil {
			st.Skipped++
		}
		if di.Deleted != nil && sc.Key == MeScope { // in the recycle bin: listed, to bring back (6.159.11.6)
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

	it := &store.Item{DriveID: drive, ID: id, Name: di.Name, Size: di.Size, ETag: di.ETag, CTag: di.CTag,
		QuickXor: di.QuickXorHash(), MTime: di.ModTime(), Scope: sc.Key, Gen: sc.Gen,
		Dir: di.Folder != nil || di.Root != nil || di.RemoteItem != nil}
	if di.ParentReference != nil && di.Root == nil {
		it.ParentDrive, it.ParentID = drive, graph.NormalizeItemID(di.ParentReference.ID)
		if it.ParentID == "" {
			it.ParentDrive = ""
		}
	}
	if sc.Key != MeScope && id == sc.ItemID { // the shared folder itself: its parent is outside the scope
		it.ParentDrive, it.ParentID = "", ""
	}
	if di.Root != nil && sc.Key == MeScope {
		it.Inode = store.RootInode
	}
	if ri := di.RemoteItem; ri != nil {
		rd := ""
		if ri.ParentReference != nil {
			rd = graph.NormalizeDriveID(ri.ParentReference.DriveID)
		}
		it.RemoteDrive, it.RemoteID = rd, graph.NormalizeItemID(ri.ID)
		key := SharedScope(it.RemoteID)
		if s, err := tx.GetScope(key); err != nil {
			return err
		} else if s == nil && rd != "" {
			if err := tx.PutScope(&store.Scope{Key: key, DriveID: rd, ItemID: it.RemoteID}); err != nil {
				return err
			}
		}
	}

	cur, err := tx.Get(drive, id)
	if err != nil {
		return err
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
		st.Updated++
	}
	if err := tx.Put(it); err != nil {
		return err
	}
	y.pending = append(y.pending, Change{Ino: it.Inode, OldParentDrive: cur.ParentDrive, OldParentID: cur.ParentID, OldName: cur.Name,
		ParentDrive: it.ParentDrive, ParentID: it.ParentID, Name: it.Name, Content: changed && !it.Conflict})
	return nil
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
