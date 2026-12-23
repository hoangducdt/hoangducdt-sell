package fusefs

import (
	"context"
	"syscall"

	"github.com/hanwen/go-fuse/v2/fs"

	"sell-onedrive/internal/content"
	"sell-onedrive/internal/store"
)

var _ fs.NodeSetxattrer = (*node)(nil)

func (n *node) Setxattr(ctx context.Context, attr string, data []byte, _ uint32) syscall.Errno {
	v := string(data)
	defer n.fsys.folderCache.Clear()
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

func subtrees(it *store.Item) [][2]string {
	out := [][2]string{{it.DriveID, it.ID}}
	if it.RemoteID != "" {
		out = append(out, [2]string{it.RemoteDrive, it.RemoteID})
	}
	return out
}

func (f *FS) pin(ctx context.Context, ino uint64, pinned bool) syscall.Errno {
	err := f.S.Update(context.WithoutCancel(ctx), func(tx *store.Tx) error {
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
		f.notify()
	}
	return errno(err)
}

func (f *FS) free(ctx context.Context, ino uint64) syscall.Errno {
	if e := f.pin(ctx, ino, false); e != 0 {
		return e
	}
	var files []*store.Item
	err := f.S.View(context.WithoutCancel(ctx), func(tx *store.Tx) error {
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
			busy = true
			continue
		}
		todo = append(todo, fl)
	}
	freed, err := f.C.FreeMany(ctx, todo, func(tx *store.Tx, fl *store.Item) error {
		return tx.Dequeue(fl.DriveID, fl.ID, store.KindDownload)
	})
	for _, fl := range freed {
		if in := f.known(fl.Inode); in != nil {
			in.NotifyContent(0, 0)
		}
	}
	if err != nil {
		return errno(err)
	}
	if len(freed) < len(todo) {
		busy = true
	}
	if busy {
		return syscall.EBUSY
	}
	return 0
}

func errorsJoinNoent(err error) error {
	if err != nil {
		return err
	}
	return syscall.ENOENT
}
