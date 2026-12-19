package fusefs

import (
	"context"
	"syscall"

	"github.com/hanwen/go-fuse/v2/fs"

	"sell-onedrive/internal/content"
	"sell-onedrive/internal/store"
)

// Pinning and freeing through extended attributes — what the shell and file managers set (6.159.8) and
// what `sell-onedrive pin | unpin | free PATH` does:
//
//	setfattr -n user.sell.pinned -v 1 FILE|DIR   always keep here (a folder: all it holds, and what comes later)
//	setfattr -n user.sell.pinned -v 0 FILE|DIR   no longer always kept (stays here until the cache needs room)
//	setfattr -n user.sell.state -v online …      free up space: only in the cloud (never a file changed here)

var _ fs.NodeSetxattrer = (*node)(nil)

// Setxattr pins, unpins or frees the node and everything under it.
func (n *node) Setxattr(ctx context.Context, attr string, data []byte, _ uint32) syscall.Errno {
	v := string(data)
	defer n.fsys.folderCache.Clear() // (folders above and below show it at once, not after folderTTL)
	switch {
	case attr == XattrPinned && (v == "1" || v == "0"):
		return n.fsys.pin(ctx, n.StableAttr().Ino, v == "1")
	case attr == XattrState && v == "online":
		return n.fsys.free(ctx, n.StableAttr().Ino)
	case attr == XattrPinned || attr == XattrState:
		return syscall.EINVAL
	}
	return syscall.ENOTSUP
}

// subtrees is where pinning a node reaches: the item, and for a shared folder's link the shared folder.
func subtrees(it *store.Item) [][2]string {
	out := [][2]string{{it.DriveID, it.ID}}
	if it.RemoteID != "" {
		out = append(out, [2]string{it.RemoteDrive, it.RemoteID})
	}
	return out
}

func (f *FS) pin(ctx context.Context, ino uint64, pinned bool) syscall.Errno {
	err := f.S.Update(ctx, func(tx *store.Tx) error {
		it, err := tx.ByInode(ino)
		if err != nil || it == nil {
			return errorsJoinNoent(err)
		}
		for _, s := range subtrees(it) {
			files, err := tx.SetPinned(s[0], s[1], pinned)
			if err != nil {
				return err
			}
			for _, fl := range files {
				if !pinned || content.Local(fl) {
					continue
				}
				if _, full, err := f.C.CachedIn(tx, fl); err != nil || full {
					continue
				}
				if err := tx.Enqueue(fl.DriveID, fl.ID, store.KindDownload); err != nil {
					return err
				}
			}
		}
		return nil
	})
	if err == nil {
		f.notify() // wake the queue: downloads to do
	}
	return errno(err)
}

func (f *FS) free(ctx context.Context, ino uint64) syscall.Errno {
	if e := f.pin(ctx, ino, false); e != 0 { // freeing ends "always keep"
		return e
	}
	var files []*store.Item
	err := f.S.View(ctx, func(tx *store.Tx) error {
		it, err := tx.ByInode(ino)
		if err != nil || it == nil {
			return errorsJoinNoent(err)
		}
		for _, s := range subtrees(it) {
			fl, err := tx.SubtreeFiles(s[0], s[1])
			if err != nil {
				return err
			}
			files = append(files, fl...)
		}
		return nil
	})
	if err != nil {
		return errno(err)
	}
	busy := false
	todo := files[:0]
	for _, fl := range files {
		if content.Local(fl) || f.Writing(fl.Inode) {
			busy = true // changed here, not uploaded: never freed
			continue
		}
		todo = append(todo, fl)
	}
	// (in batches, a download queued for each dropped in the same commit — audit 6.159.10 P5-5)
	freed, err := f.C.FreeMany(ctx, todo, func(tx *store.Tx, fl *store.Item) error {
		return tx.Dequeue(fl.DriveID, fl.ID, store.KindDownload)
	})
	for _, fl := range freed {
		if in := f.known(fl.Inode); in != nil {
			in.NotifyContent(0, 0) // drop the kernel's pages too
		}
	}
	if err != nil {
		return errno(err)
	}
	if len(freed) < len(todo) {
		busy = true // changed here meanwhile
	}
	if busy {
		return syscall.EBUSY // the rest is freed; files with local changes stay until uploaded
	}
	return 0
}

func errorsJoinNoent(err error) error {
	if err != nil {
		return err
	}
	return syscall.ENOENT
}
