package fusefs

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"syscall"
	"time"

	"github.com/hanwen/go-fuse/v2/fs"
	"github.com/hanwen/go-fuse/v2/fuse"

	"sell-onedrive/internal/content"
	"sell-onedrive/internal/delta"
	"sell-onedrive/internal/names"
	"sell-onedrive/internal/remote"
	"sell-onedrive/internal/store"
)

// Changes made here (6.159.5.1): every one is done to the store and the cache first — the item is marked
// changed (durably, synchronous=FULL) before the kernel gets an answer — and queued for the cloud; nothing
// waits for the network. A file opened for writing is downloaded whole first (an upload sends the whole
// file); offline, only a file already here can be changed.

var (
	_ fs.NodeCreater   = (*node)(nil)
	_ fs.NodeMkdirer   = (*node)(nil)
	_ fs.NodeUnlinker  = (*node)(nil)
	_ fs.NodeRmdirer   = (*node)(nil)
	_ fs.NodeRenamer   = (*node)(nil)
	_ fs.NodeSetattrer = (*node)(nil)
	_ fs.NodeWriter    = (*node)(nil)
	_ fs.NodeFlusher   = (*node)(nil)
	_ fs.NodeFsyncer   = (*node)(nil)
	_ fs.NodeReleaser  = (*node)(nil)
)

// writer is a file open for writing: its size and mtime live here until flushed to the store.
type writer struct {
	f     *os.File
	open  int
	size  int64
	mtime time.Time
	dirty bool // size / mtime not in the store yet
}

// renameNoReplace is RENAME_NOREPLACE of renameat2(2); RENAME_EXCHANGE and whiteouts are refused.
const renameNoReplace = 1

// handle marks a writable open.
type handle struct {
	ino uint64
	// opened with O_APPEND: writes go at the end of the file here — the kernel's offset comes from the size
	// it holds, which a version from the cloud may have changed (it does not ask again before appending)
	append bool
}

func errno(err error) syscall.Errno {
	var e syscall.Errno
	switch {
	case err == nil:
		return 0
	case errors.As(err, &e):
		return e
	case errors.Is(err, context.Canceled):
		return syscall.EINTR
	case errors.Is(err, names.ErrInvalid):
		return syscall.EINVAL
	}
	return syscall.EIO
}

// overlay applies an open writer's size / mtime to an item read from the store.
func (f *FS) overlay(it *store.Item) *store.Item {
	f.mu.Lock()
	defer f.mu.Unlock()
	if w := f.writers[it.Inode]; w != nil {
		c := *it
		c.Size, c.MTime = w.size, w.mtime
		return &c
	}
	return it
}

// names are the drive's rules for file names.
func (f *FS) names() remote.Names {
	if f.Names == nil {
		return names.OneDrive{}
	}
	return f.Names
}

// scopeOf is the delta scope of what is made inside folder it.
func scopeOf(it *store.Item) string {
	if it.RemoteID != "" {
		return delta.SharedScope(it.RemoteID)
	}
	return it.Scope
}

// parent returns the node's own item and where its children go.
func (n *node) parent(tx *store.Tx) (*store.Item, string, string, error) {
	p, err := tx.ByInode(n.StableAttr().Ino)
	if err != nil || p == nil {
		return nil, "", "", errors.Join(err, syscall.ENOENT)
	}
	if !p.Dir {
		return nil, "", "", syscall.ENOTDIR
	}
	d, id := dirOf(p)
	return p, d, id, nil
}

// clash returns a visible child of (drive, id) that OneDrive would see as name (it ignores case), skipping
// the item self.
func (f *FS) clash(tx *store.Tx, drive, id, name string, self *store.Item) (*store.Item, error) {
	kids, err := tx.VisibleChildren(drive, id)
	if err != nil {
		return nil, err
	}
	rules := f.names()
	for _, k := range kids {
		if rules.Same(k.Name, name) && (self == nil || k.ID != self.ID || k.DriveID != self.DriveID) {
			return k, nil
		}
	}
	return nil, nil
}

func (f *FS) openFile(it *store.Item, flag int) (*os.File, error) {
	p := f.C.Path(it.DriveID, it.ID)
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return nil, err
	}
	return os.OpenFile(p, flag|os.O_RDWR, 0o600)
}

// preparing: the opens for writing of a file under way (n), and whether one found the file with nothing
// changed here (clean: the cloud's contents — the first writer cuts what is behind its size)
type preparing struct {
	n     int
	clean bool
}

// prepare holds a place for a writer of ino before its change is written down: from then the queue sees it as
// being written (it read the whole file, old tail included, in the gap — F2). The returned func lets it go.
func (f *FS) prepare(ino uint64) func() {
	f.mu.Lock()
	p := f.preparing[ino]
	if p == nil {
		p = &preparing{}
		f.preparing[ino] = p
	}
	p.n++
	f.mu.Unlock()
	return func() {
		f.mu.Lock()
		if p.n--; p.n == 0 {
			delete(f.preparing, ino)
		}
		f.mu.Unlock()
	}
}

// found clean: an open of ino saw nothing changed here (the first writer registered cuts — F1)
func (f *FS) foundClean(ino uint64) {
	f.mu.Lock()
	if p := f.preparing[ino]; p != nil {
		p.clean = true
	}
	f.mu.Unlock()
}

// startWriting registers a writable open of it (file already prepared).
func (f *FS) startWriting(it *store.Item, file *os.File) (*handle, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	// whether to cut: decided here, by the first writer, for every open prepared with it — not by the open
	// that registers first (one seeing another's change written down did not cut, nor then the one that
	// found it clean: F1). Taken once: an open after this writer is gone finds the change here.
	cut := false
	if p := f.preparing[it.Inode]; p != nil && f.writers[it.Inode] == nil {
		cut, p.clean = p.clean, false
	}
	if w := f.writers[it.Inode]; w != nil {
		w.open++
		file.Close()
		return &handle{ino: it.Inode}, nil
	}
	// the first writer: the file here holds no more than its recorded size. An older, longer version can still
	// be behind it (emptied in the cloud: nothing to download, the old bytes stay), and the upload reads the
	// whole file — its old tail went to the cloud (audit 6.160.8 R1-05). Not with a writer already on it: its
	// writes are in the file before they are in the record; nor with a change of its own waiting to be sent
	// (cut: the cloud's contents, nothing changed here — a size not recorded, a store error at a close, would
	// lose the bytes written). Not cut: refused, never sent.
	var err error
	var st os.FileInfo
	if cut {
		st, err = file.Stat()
	}
	if err == nil && cut && st.Size() > it.Size {
		err = file.Truncate(it.Size)
	}
	if err != nil {
		file.Close()
		return nil, err
	}
	f.writers[it.Inode] = &writer{f: file, open: 1, size: it.Size, mtime: it.MTime}
	return &handle{ino: it.Inode}, nil
}

// markChanged makes it the changed-here copy, durably, and queues its upload.
func (f *FS) markChanged(tx *store.Tx, it *store.Item) error {
	it.Dirty, it.Content = true, store.Available
	if err := tx.Put(it); err != nil {
		return err
	}
	if err := f.C.MarkLocal(tx, it); err != nil {
		return err
	}
	return tx.Enqueue(it.DriveID, it.ID, store.KindUpload)
}

// errNewerVersion: the cloud's content changed while it was being fetched for writing (EAGAIN if it keeps
// changing).
var errNewerVersion = fmt.Errorf("changed in the cloud meanwhile: %w", syscall.EAGAIN)

// errDropped: the cache let go of the file between its download and the change (EAGAIN if it keeps on).
var errDropped = fmt.Errorf("no longer whole here: %w", syscall.EAGAIN)

// sameVersion: the same content in the cloud.
func sameVersion(a, b *store.Item) bool {
	return a.CTag == b.CTag && a.QuickXor == b.QuickXor && a.Size == b.Size
}

// openWrite prepares a file for writing: whole here, marked changed, earlier downloads settled.
func (n *node) openWrite(ctx context.Context, flags uint32) (*handle, syscall.Errno) {
	it, e := n.item(ctx)
	if e != 0 {
		return nil, e
	}
	if it == nil {
		return nil, syscall.ENOENT
	}
	if it.Dir {
		return nil, syscall.EISDIR
	}
	if it.ReadOnly {
		return nil, syscall.EACCES
	}
	trunc := flags&syscall.O_TRUNC != 0
	defer n.fsys.prepare(it.Inode)() // (a writer to come: the queue waits — F2)
	var err error
	for try := 0; ; try++ {
		if !trunc && !content.Local(it) {
			if err := n.fsys.C.Hydrate(ctx, it); err != nil {
				return nil, syscall.EIO // offline and not all here: cannot be changed now
			}
			if hook := n.fsys.afterHydrate.Load(); hook != nil {
				(*hook)()
			}
		}
		err = n.fsys.S.Update(ctx, func(tx *store.Tx) error {
			cur, err := tx.Get(it.DriveID, it.ID)
			if err != nil || cur == nil {
				return errors.Join(err, syscall.ENOENT)
			}
			// a newer version came meanwhile: what is here is the old one — the edit would be made on it
			// and sent over the newer with no conflict copy (audit 6.159.10 F-01); its bytes first
			if !trunc && !content.Local(it) && !content.Local(cur) && !sameVersion(it, cur) {
				*it = *cur
				return errNewerVersion
			}
			if !trunc && !content.Local(cur) { // (marked changed with parts missing, zeros would be uploaded)
				if whole, err := n.fsys.C.WholeIn(tx, cur); err != nil {
					return err
				} else if !whole {
					return errDropped
				}
			}
			*it = *cur
			if !cur.Dirty { // (no change of its own here before this one: the file holds the cloud's contents)
				n.fsys.foundClean(it.Inode)
			}
			if trunc {
				it.Size, it.MTime = 0, time.Now()
			}
			return n.fsys.markChanged(tx, it)
		})
		if !(errors.Is(err, errNewerVersion) || errors.Is(err, errDropped)) || try == 3 {
			break
		}
	}
	if err != nil {
		return nil, errno(err)
	}
	if hook := n.fsys.beforeWriter.Load(); hook != nil {
		(*hook)()
	}
	if err := n.fsys.C.Settle(ctx, it); err != nil {
		return nil, errno(err)
	}
	flag := 0
	if trunc {
		flag = os.O_TRUNC | os.O_CREATE
	} else if it.Size == 0 {
		flag = os.O_CREATE // (an empty file of the cloud: nothing was downloaded)
	}
	file, err := n.fsys.openFile(it, flag)
	if err != nil {
		return nil, errno(err)
	}
	h, err := n.fsys.startWriting(it, file)
	if err != nil {
		return nil, errno(err)
	}
	return h, 0
}

// Write writes at off into the file here.
func (n *node) Write(ctx context.Context, fh fs.FileHandle, data []byte, off int64) (uint32, syscall.Errno) {
	h, ok := fh.(*handle)
	if !ok {
		return 0, syscall.EBADF
	}
	n.fsys.mu.Lock()
	w := n.fsys.writers[h.ino]
	n.fsys.mu.Unlock()
	if w == nil {
		return 0, syscall.EBADF
	}
	moved := false
	if h.append {
		n.fsys.mu.Lock()
		moved, off = off != w.size, w.size
		n.fsys.mu.Unlock()
	}
	got, err := w.f.WriteAt(data, off)
	if moved { // the kernel's size was not the file's: it asks again
		go n.NotifyContent(-1, 0)
	}
	n.fsys.mu.Lock()
	if end := off + int64(got); end > w.size {
		w.size = end
	}
	w.mtime, w.dirty = time.Now(), true
	n.fsys.mu.Unlock()
	if err != nil {
		return uint32(got), errno(err)
	}
	return uint32(got), 0
}

// persist writes an open file's size and mtime to the store.
func (f *FS) persist(ctx context.Context, ino uint64, sync bool) syscall.Errno {
	f.mu.Lock()
	w := f.writers[ino]
	if w == nil {
		f.mu.Unlock()
		return 0
	}
	size, mtime, changed, file := w.size, w.mtime, w.dirty, w.f
	w.dirty = false
	f.mu.Unlock()
	if sync {
		if err := file.Sync(); err != nil {
			return errno(err)
		}
	}
	if !changed {
		return 0
	}
	err := f.S.Update(ctx, func(tx *store.Tx) error {
		it, err := tx.ByInode(ino)
		if err != nil || it == nil {
			return err // deleted while open
		}
		it.Size, it.MTime = size, mtime
		return f.markChanged(tx, it)
	})
	return errno(err)
}

// Flush (close) saves the size and mtime.
func (n *node) Flush(ctx context.Context, fh fs.FileHandle) syscall.Errno {
	if h, ok := fh.(*handle); ok {
		return n.fsys.persist(ctx, h.ino, false)
	}
	return 0
}

// Fsync syncs the file here and saves its size and mtime.
func (n *node) Fsync(ctx context.Context, fh fs.FileHandle, _ uint32) syscall.Errno {
	if h, ok := fh.(*handle); ok {
		return n.fsys.persist(ctx, h.ino, true)
	}
	return 0
}

// Release ends a writable open; the last one closes the file (the upload may go once nothing writes).
func (n *node) Release(ctx context.Context, fh fs.FileHandle) syscall.Errno {
	h, ok := fh.(*handle)
	if !ok {
		return 0
	}
	e := n.fsys.persist(ctx, h.ino, false)
	n.fsys.mu.Lock()
	if w := n.fsys.writers[h.ino]; w != nil {
		if w.open--; w.open <= 0 {
			w.f.Close()
			delete(n.fsys.writers, h.ino)
		}
	}
	n.fsys.mu.Unlock()
	if n.fsys.Changed != nil {
		n.fsys.Changed()
	}
	return e
}

// Writing reports whether a file is open for writing (the upload waits for it to be closed).
func (f *FS) Writing(ino uint64) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.writers[ino] != nil || f.preparing[ino] != nil
}

// Setattr: size (truncate) and, for a file changed here, mtime; mode and owner are not kept by OneDrive.
func (n *node) Setattr(ctx context.Context, fh fs.FileHandle, in *fuse.SetAttrIn, out *fuse.AttrOut) syscall.Errno {
	ino := n.StableAttr().Ino
	if size, ok := in.GetSize(); ok {
		h, open := fh.(*handle)
		if !open || h == nil {
			var flags uint32
			if size == 0 { // (cut to nothing: nothing of it needed — offline it was EIO, audit 6.159.10 F-25)
				flags = syscall.O_TRUNC
			}
			var e syscall.Errno
			if h, e = n.openWrite(ctx, flags); e != 0 {
				return e
			}
			defer n.Release(ctx, h)
		}
		n.fsys.mu.Lock()
		w := n.fsys.writers[ino]
		n.fsys.mu.Unlock()
		if w == nil {
			return syscall.EBADF
		}
		if err := w.f.Truncate(int64(size)); err != nil {
			return errno(err)
		}
		n.fsys.mu.Lock()
		w.size, w.mtime, w.dirty = int64(size), time.Now(), true
		n.fsys.mu.Unlock()
		if e := n.fsys.persist(ctx, ino, false); e != 0 {
			return e
		}
	}
	if mt, ok := in.GetMTime(); ok {
		n.fsys.mu.Lock()
		w := n.fsys.writers[ino]
		if w != nil {
			w.mtime, w.dirty = mt, true
		}
		n.fsys.mu.Unlock()
		if w != nil {
			if e := n.fsys.persist(ctx, ino, false); e != 0 {
				return e
			}
		} else {
			// a file changed here keeps the mtime it is given (cp -p, rsync); a clean one keeps the cloud's
			err := n.fsys.S.Update(ctx, func(tx *store.Tx) error {
				it, err := tx.ByInode(ino)
				if err != nil || it == nil || !content.Local(it) {
					return err
				}
				it.MTime = mt
				return tx.Put(it)
			})
			if err != nil {
				return errno(err)
			}
		}
	}
	return n.Getattr(ctx, fh, out)
}

// Create makes a new file here and opens it for writing.
func (n *node) Create(ctx context.Context, name string, flags, mode uint32, out *fuse.EntryOut) (*fs.Inode, fs.FileHandle, uint32, syscall.Errno) {
	if err := n.fsys.names().Check(name); err != nil {
		return nil, nil, 0, syscall.EINVAL
	}
	var it *store.Item
	err := n.fsys.S.Update(ctx, func(tx *store.Tx) error {
		p, d, id, err := n.parent(tx)
		if err != nil {
			return err
		}
		if c, err := n.fsys.clash(tx, d, id, name, nil); err != nil || c != nil {
			return errors.Join(err, syscall.EEXIST)
		}
		it = &store.Item{DriveID: d, ID: store.NewLocalID(), ParentDrive: d, ParentID: id, Name: name,
			Scope: scopeOf(p), MTime: time.Now(), Pinned: p.Pinned}
		return n.fsys.markChanged(tx, it)
	})
	if err != nil {
		return nil, nil, 0, errno(err)
	}
	file, err := n.fsys.openFile(it, os.O_CREATE|os.O_TRUNC)
	if err != nil {
		return nil, nil, 0, errno(err)
	}
	h, err := n.fsys.startWriting(it, file) // (made empty: O_TRUNC; nothing prepared, nothing cut)
	if err != nil {
		return nil, nil, 0, errno(err)
	}
	return n.child(ctx, it, 0, out), h, 0, 0
}

// Mkdir makes a folder here.
func (n *node) Mkdir(ctx context.Context, name string, mode uint32, out *fuse.EntryOut) (*fs.Inode, syscall.Errno) {
	if err := n.fsys.names().Check(name); err != nil {
		return nil, syscall.EINVAL
	}
	var it *store.Item
	err := n.fsys.S.Update(ctx, func(tx *store.Tx) error {
		p, d, id, err := n.parent(tx)
		if err != nil {
			return err
		}
		if c, err := n.fsys.clash(tx, d, id, name, nil); err != nil || c != nil {
			return errors.Join(err, syscall.EEXIST)
		}
		it = &store.Item{DriveID: d, ID: store.NewLocalID(), ParentDrive: d, ParentID: id, Name: name, Dir: true,
			Scope: scopeOf(p), MTime: time.Now(), Pinned: p.Pinned}
		if err := tx.Put(it); err != nil {
			return err
		}
		return tx.Enqueue(it.DriveID, it.ID, store.KindMkdir)
	})
	if err != nil {
		return nil, errno(err)
	}
	n.fsys.notify()
	return n.child(ctx, it, 0, out), 0
}

// remove deletes it here: an item never uploaded just goes; any other is hidden and its deletion queued.
func (f *FS) remove(tx *store.Tx, it *store.Item) error {
	for _, k := range []string{store.KindUpload, store.KindMove, store.KindMkdir, store.KindDownload} {
		if err := tx.Dequeue(it.DriveID, it.ID, k); err != nil {
			return err
		}
	}
	_ = os.Remove(f.C.Path(it.DriveID, it.ID))
	if err := tx.DeleteCache(it.DriveID, it.ID); err != nil {
		return err
	}
	if it.IsLocal() {
		return tx.Delete(it.DriveID, it.ID)
	}
	it.LocalDeleted, it.Dirty, it.Content = true, false, store.Online
	if err := tx.Put(it); err != nil {
		return err
	}
	return tx.Enqueue(it.DriveID, it.ID, store.KindDelete)
}

func (n *node) unlink(ctx context.Context, name string, dir bool) syscall.Errno {
	err := n.fsys.S.Update(ctx, func(tx *store.Tx) error {
		_, d, id, err := n.parent(tx)
		if err != nil {
			return err
		}
		it, err := tx.Child(d, id, name)
		if err != nil || it == nil {
			return errors.Join(err, syscall.ENOENT)
		}
		switch {
		case dir && !it.Dir:
			return syscall.ENOTDIR
		case !dir && it.Dir:
			return syscall.EISDIR
		case it.RemoteID != "":
			return syscall.EPERM // removing a shared folder from "my files" is not done from here
		}
		if dir {
			cd, cid := dirOf(it)
			if kids, err := tx.VisibleChildren(cd, cid); err != nil || len(kids) > 0 {
				return errors.Join(err, syscall.ENOTEMPTY)
			}
		}
		return n.fsys.remove(tx, it)
	})
	if err == nil {
		n.fsys.notify()
	}
	return errno(err)
}

// Unlink deletes a file.
func (n *node) Unlink(ctx context.Context, name string) syscall.Errno {
	return n.unlink(ctx, name, false)
}

// Rmdir deletes an empty folder.
func (n *node) Rmdir(ctx context.Context, name string) syscall.Errno {
	return n.unlink(ctx, name, true)
}

// Rename renames / moves here and queues the move; a target of the same name is replaced (POSIX).
func (n *node) Rename(ctx context.Context, name string, newParent fs.InodeEmbedder, newName string, flags uint32) syscall.Errno {
	if flags&^renameNoReplace != 0 { // RENAME_EXCHANGE, whiteouts
		return syscall.EINVAL
	}
	if err := n.fsys.names().Check(newName); err != nil {
		return syscall.EINVAL
	}
	np, ok := newParent.(*node)
	if !ok {
		return syscall.EXDEV
	}
	// a file about to be replaced (an editor's safe-save): its downloads end first, none starts until it is
	// replaced — one opening it after wrote the cloud's old bytes over the new content (audit 6.159.10 F-15)
	var target *store.Item
	_ = n.fsys.S.View(ctx, func(tx *store.Tx) error {
		_, nd, nid, err := np.parent(tx)
		if err == nil {
			target, err = n.fsys.clash(tx, nd, nid, newName, nil)
		}
		return err
	})
	if target != nil && !target.Dir && !content.Local(target) {
		release, err := n.fsys.C.Hold(ctx, target)
		if err != nil {
			return errno(err)
		}
		defer release()
	}
	err := n.fsys.S.Update(ctx, func(tx *store.Tx) error {
		_, d, id, err := n.parent(tx)
		if err != nil {
			return err
		}
		src, err := tx.Child(d, id, name)
		if err != nil || src == nil {
			return errors.Join(err, syscall.ENOENT)
		}
		if src.RemoteID != "" {
			return syscall.EPERM
		}
		_, nd, nid, err := np.parent(tx)
		if err != nil {
			return err
		}
		if nd != src.DriveID {
			return syscall.EXDEV // between the user's drive and a shared one: copy, then delete
		}
		if src.Dir { // never into itself
			for at := nid; at != ""; {
				if at == src.ID {
					return syscall.EINVAL
				}
				p, err := tx.Get(nd, at)
				if err != nil || p == nil {
					break
				}
				at = p.ParentID
			}
		}
		old, err := n.fsys.clash(tx, nd, nid, newName, src)
		if err != nil {
			return err
		}
		if old != nil {
			switch {
			case old.Name != newName:
				return syscall.EEXIST // another name OneDrive sees as the same: never silently replaced
			case flags&renameNoReplace != 0:
				return syscall.EEXIST
			case old.Dir && !src.Dir:
				return syscall.EISDIR
			case !old.Dir && src.Dir:
				return syscall.ENOTDIR
			case old.RemoteID != "":
				return syscall.EPERM
			}
			if old.Dir {
				cd, cid := dirOf(old)
				if kids, err := tx.VisibleChildren(cd, cid); err != nil || len(kids) > 0 {
					return errors.Join(err, syscall.ENOTEMPTY)
				}
			}
			if old.ReadOnly { // (its place taken by other content: an online document lost)
				return syscall.EACCES
			}
			if !old.Dir && src.IsLocal() && !old.IsLocal() && old.RemoteID == "" {
				return n.fsys.replaceContent(tx, src, old)
			}
			if err := n.fsys.remove(tx, old); err != nil {
				return err
			}
		}
		if src.Name == newName && src.ParentID == nid {
			return nil
		}
		src.Name, src.ParentDrive, src.ParentID = newName, nd, nid
		if !src.IsLocal() { // a new item goes up with its current name anyway
			src.LocalMeta = true
			if err := tx.Enqueue(src.DriveID, src.ID, store.KindMove); err != nil {
				return err
			}
		}
		return tx.Put(src)
	})
	if err == nil {
		n.fsys.notify()
	}
	return errno(err)
}

// replaceContent is the safe-save of editors (write a new file, rename it over the old one): the cloud
// item keeps its ID — and so its version history and shares — and gets the new content as a change; the
// inode is the renamed file's (the old file is gone, as POSIX says).
func (f *FS) replaceContent(tx *store.Tx, src, old *store.Item) error {
	from, to := f.C.Path(src.DriveID, src.ID), f.C.Path(old.DriveID, old.ID)
	if err := tx.Delete(src.DriveID, src.ID); err != nil { // (its inode moves to old: unique)
		return err
	}
	if err := tx.DeleteCache(src.DriveID, src.ID); err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(to), 0o700); err != nil {
		return err
	}
	if err := os.Rename(from, to); err != nil {
		return err
	}
	tx.OnRollback(func() { _ = os.Rename(to, from) }) // (the only copy back where the database points — F-14)
	for _, k := range []string{store.KindDownload, store.KindMove} {
		if err := tx.Dequeue(old.DriveID, old.ID, k); err != nil {
			return err
		}
	}
	old.Inode, old.Size, old.MTime = src.Inode, src.Size, src.MTime
	f.mu.Lock()
	if w := f.writers[src.Inode]; w != nil { // still open: its size is the truth
		old.Size, old.MTime = w.size, w.mtime
	}
	f.mu.Unlock()
	return f.markChanged(tx, old)
}

func (f *FS) notify() {
	if f.Changed != nil {
		f.Changed()
	}
}

// Recover, at start, fixes what a crash may have left: a file changed here gets the size its file has.
func (f *FS) Recover(ctx context.Context) error {
	return f.S.Update(ctx, func(tx *store.Tx) error {
		q, err := tx.Transfers(store.KindUpload)
		if err != nil {
			return err
		}
		for _, t := range q {
			it, err := tx.Get(t.DriveID, t.ItemID)
			if err != nil || it == nil || it.Dir {
				continue
			}
			fi, err := os.Stat(f.C.Path(it.DriveID, it.ID))
			if err != nil || fi.Size() == it.Size {
				continue
			}
			it.Size = fi.Size()
			if err := f.markChanged(tx, it); err != nil {
				return err
			}
		}
		return nil
	})
}
