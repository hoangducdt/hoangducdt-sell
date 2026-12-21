// Package fusefs shows the store as a file system (go-fuse v2): every item with its stable inode from the
// store, contents read block by block through the content cache, and the state of each file in the extended
// attributes user.sell.state / user.sell.pinned for the shell and file managers
// (docs/6.159.1-onedrive-design.md, decisions 3, 7, 8). This part is read-only; writing comes with 6.159.5.
package fusefs

import (
	"context"
	"errors"
	"io"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/hanwen/go-fuse/v2/fs"
	"github.com/hanwen/go-fuse/v2/fuse"

	"sell-onedrive/internal/content"
	"sell-onedrive/internal/delta"
	"sell-onedrive/internal/remote"
	"sell-onedrive/internal/store"
)

// Extended attributes.
const (
	XattrState  = "user.sell.state"  // online / partial / available / pinned / dirty / conflict / local
	XattrPinned = "user.sell.pinned" // 1 / 0
)

// FS is the mounted file system.
type FS struct {
	S *store.Store

	folderCache  sync.Map     // drive\x00id → folderCached
	folderPruned atomic.Int64 // folderCache last tidied, unix ns (at most each minute: P5-7)
	C            *content.Cache
	// Quota, if set, gives total and used bytes for statfs (df).
	Quota func() (total, used int64)
	// Names are the drive's rules for file names [OneDrive's].
	Names remote.Names
	// Changed, if set, is called after a change made here was queued (to wake the uploader).
	Changed func()

	mu      sync.Mutex
	nodes   map[uint64]*fs.Inode // inodes the kernel knows, for invalidation
	root    *node
	writers map[uint64]*writer // files open for writing
	// files whose open for writing is being prepared (changed in the store, no writer yet): the queue does
	// not send them, and the first writer cuts the file if any of these opens found nothing changed here
	// (audit 6.160.8.10 F1, F2)
	preparing map[uint64]*preparing

	afterHydrate atomic.Pointer[func()] // tests: runs between a file's download and its change here
	beforeWriter atomic.Pointer[func()] // tests: runs between a file's change written down and its writer
}

// Root returns the root node to mount.
func (f *FS) Root() fs.InodeEmbedder {
	f.nodes = map[uint64]*fs.Inode{}
	f.writers = map[uint64]*writer{}
	f.preparing = map[uint64]*preparing{}
	f.root = &node{fsys: f}
	return f.root
}

// Options are the mount options: attributes and entries cached long, the kernel told when the cloud
// changes something (Invalidate).
func Options(account string) *fs.Options {
	ttl, neg := 10*time.Minute, 30*time.Second
	return &fs.Options{
		EntryTimeout:    &ttl,
		AttrTimeout:     &ttl,
		NegativeTimeout: &neg,
		RootStableAttr:  &fs.StableAttr{Ino: store.RootInode, Mode: fuse.S_IFDIR},
		MountOptions: fuse.MountOptions{
			FsName:        "sell-" + account,
			Name:          account,
			MaxReadAhead:  1 << 20,
			DisableXAttrs: false,
		},
		UID: uint32(syscall.Getuid()),
		GID: uint32(syscall.Getgid()),
	}
}

type node struct {
	fs.Inode
	fsys *FS
	// where this folder's children are (dirOf), known from the lookup that made the node: a lookup inside
	// it is then one query. Empty for the root until the first sync.
	cdrive, cid string
}

var (
	_ fs.NodeLookuper    = (*node)(nil)
	_ fs.NodeReaddirer   = (*node)(nil)
	_ fs.NodeGetattrer   = (*node)(nil)
	_ fs.NodeOpener      = (*node)(nil)
	_ fs.NodeReader      = (*node)(nil)
	_ fs.NodeGetxattrer  = (*node)(nil)
	_ fs.NodeListxattrer = (*node)(nil)
	_ fs.NodeStatfser    = (*node)(nil)
	_ fs.NodeOnForgetter = (*node)(nil)
)

func (f *FS) view(ctx context.Context, fn func(*store.Tx) error) syscall.Errno {
	if err := f.S.View(ctx, fn); err != nil {
		if errors.Is(err, context.Canceled) {
			return syscall.EINTR
		}
		return syscall.EIO
	}
	return 0
}

// item is the node's item (nil for a root not synced yet).
func (n *node) item(ctx context.Context) (*store.Item, syscall.Errno) {
	var it *store.Item
	errno := n.fsys.view(ctx, func(tx *store.Tx) (err error) { it, err = tx.ByInode(n.StableAttr().Ino); return })
	return it, errno
}

// dirOf is where a folder's children live: a shared folder's link shows the shared folder's contents.
func dirOf(it *store.Item) (string, string) {
	if it.RemoteID != "" {
		return it.RemoteDrive, it.RemoteID
	}
	return it.DriveID, it.ID
}

func (f *FS) fill(it *store.Item, cached int64, out *fuse.Attr) {
	it = f.overlay(it)
	out.Ino = it.Inode
	if it.Dir {
		out.Mode = fuse.S_IFDIR | 0o755
		out.Nlink = 2
	} else {
		out.Mode = fuse.S_IFREG | 0o644
		if it.ReadOnly {
			out.Mode = fuse.S_IFREG | 0o444
		}
		out.Nlink = 1
		out.Size = uint64(it.Size)
		out.Blocks = uint64((cached + 511) / 512) // what is on this machine: du shows local use
	}
	if !it.MTime.IsZero() {
		out.SetTimes(nil, &it.MTime, &it.MTime)
	}
	out.Uid, out.Gid = uint32(syscall.Getuid()), uint32(syscall.Getgid())
	out.Blksize = 1 << 16
}

// cachedIn is how much of a file is here, read in the caller's transaction.
func (f *FS) cachedIn(tx *store.Tx, it *store.Item) int64 {
	if f.C == nil || it.Dir {
		return 0
	}
	n, _, err := f.C.CachedIn(tx, it)
	if err != nil {
		return 0
	}
	return n
}

func (n *node) child(ctx context.Context, it *store.Item, cached int64, out *fuse.EntryOut) *fs.Inode {
	n.fsys.fill(it, cached, &out.Attr)
	mode := uint32(fuse.S_IFREG)
	if it.Dir {
		mode = fuse.S_IFDIR
	}
	cd, cid := dirOf(it)
	// a file has no children: nothing kept (a node for each item the kernel holds — audit 6.159.10 P5-1);
	// a folder made here gets its cloud ID once made there (Rekey): read it each time
	if !it.Dir || strings.HasPrefix(cid, store.LocalPrefix) {
		cd, cid = "", ""
	}
	// The kernel may look a name up again while it still holds the inode: go-fuse then keeps its node and
	// drops a new one, so the node already known is the one to give (and to keep for notifications — a
	// new one was never seen by the kernel: every NotifyContent / NotifyEntry for it failed with ENOENT,
	// a freed file still read from the kernel's pages and a file changed in the cloud could too).
	if old := n.fsys.known(it.Inode); old != nil && old.StableAttr().Mode == mode {
		return old
	}
	ch := n.NewInode(ctx, &node{fsys: n.fsys, cdrive: cd, cid: cid}, fs.StableAttr{Mode: mode, Ino: it.Inode})
	n.fsys.mu.Lock()
	if old := n.fsys.nodes[it.Inode]; old != nil && old.StableAttr().Mode == mode { // a lookup in parallel
		n.fsys.mu.Unlock()
		return old
	}
	n.fsys.nodes[it.Inode] = ch
	n.fsys.mu.Unlock()
	return ch
}

// dir returns where the node's children are: remembered, or (the root before its first lookup) read.
func (n *node) dir(tx *store.Tx) (string, string, error) {
	if n.cid != "" {
		return n.cdrive, n.cid, nil
	}
	d, err := tx.ByInode(n.StableAttr().Ino)
	if err != nil || d == nil {
		return "", "", err
	}
	cd, cid := dirOf(d)
	return cd, cid, nil
}

// Lookup finds a child by name: one read transaction, one indexed query (+ its cache record).
func (n *node) Lookup(ctx context.Context, name string, out *fuse.EntryOut) (*fs.Inode, syscall.Errno) {
	var it *store.Item
	var cached int64
	errno := n.fsys.view(ctx, func(tx *store.Tx) error {
		d, id, err := n.dir(tx)
		if err != nil || id == "" {
			return err
		}
		if it, err = tx.Child(d, id, name); err != nil || it == nil {
			return err
		}
		cached = n.fsys.cachedIn(tx, it)
		return nil
	})
	if errno != 0 {
		return nil, errno
	}
	if it == nil {
		return nil, syscall.ENOENT
	}
	return n.child(ctx, it, cached, out), 0
}

// Readdir lists a folder.
func (n *node) Readdir(ctx context.Context) (fs.DirStream, syscall.Errno) {
	var kids []*store.Item
	errno := n.fsys.view(ctx, func(tx *store.Tx) error {
		d, id, err := n.dir(tx)
		if err != nil || id == "" {
			return err
		}
		kids, err = tx.VisibleChildren(d, id) // (deletions made here hidden, as Lookup does — F-06)
		return err
	})
	if errno != 0 {
		return nil, errno
	}
	ents := make([]fuse.DirEntry, 0, len(kids))
	for _, k := range kids {
		mode := uint32(fuse.S_IFREG)
		if k.Dir {
			mode = fuse.S_IFDIR
		}
		ents = append(ents, fuse.DirEntry{Name: k.Name, Ino: k.Inode, Mode: mode})
	}
	return fs.NewListDirStream(ents), 0
}

// Getattr reads the attributes from the store (one read transaction).
func (n *node) Getattr(ctx context.Context, _ fs.FileHandle, out *fuse.AttrOut) syscall.Errno {
	var it *store.Item
	var cached int64
	errno := n.fsys.view(ctx, func(tx *store.Tx) (err error) {
		if it, err = tx.ByInode(n.StableAttr().Ino); err == nil && it != nil {
			cached = n.fsys.cachedIn(tx, it)
		}
		return err
	})
	if errno != 0 {
		return errno
	}
	if it == nil {
		if n.StableAttr().Ino == store.RootInode { // mounted before the first sync
			out.Mode = fuse.S_IFDIR | 0o755
			out.Ino = store.RootInode
			return 0
		}
		return syscall.ENOENT
	}
	n.fsys.fill(it, cached, &out.Attr)
	return 0
}

// Open: reading goes through the content cache; writing prepares the file here (write.go).
func (n *node) Open(ctx context.Context, flags uint32) (fs.FileHandle, uint32, syscall.Errno) {
	if flags&(syscall.O_WRONLY|syscall.O_RDWR|syscall.O_TRUNC) != 0 {
		h, e := n.openWrite(ctx, flags)
		if e != 0 {
			return nil, 0, e
		}
		h.append = flags&syscall.O_APPEND != 0
		return h, 0, 0
	}
	return nil, fuse.FOPEN_KEEP_CACHE, 0 // (Invalidate drops the page cache when the content changes)
}

// Read reads through the content cache; data not here while offline is EIO.
func (n *node) Read(ctx context.Context, _ fs.FileHandle, dest []byte, off int64) (fuse.ReadResult, syscall.Errno) {
	it, errno := n.item(ctx)
	if errno != 0 {
		return nil, errno
	}
	if it == nil || it.Dir {
		return nil, syscall.EISDIR
	}
	got, err := n.fsys.C.ReadAt(ctx, n.fsys.overlay(it), dest, off)
	if err != nil && !errors.Is(err, io.EOF) {
		if errors.Is(err, context.Canceled) {
			return nil, syscall.EINTR
		}
		return nil, syscall.EIO
	}
	return fuse.ReadResultData(dest[:got]), 0
}

// State is what user.sell.state shows for an item.
func (f *FS) State(ctx context.Context, it *store.Item) string {
	switch {
	case it.Conflict:
		return "conflict"
	case it.Orphan:
		return "local"
	case it.Dirty:
		return "dirty"
	case it.Dir:
		d, id := it.DriveID, it.ID
		if it.RemoteID != "" { // a shared folder's link: what is in the folder it shows
			d, id = it.RemoteDrive, it.RemoteID
		}
		var sum store.FolderSum
		if f.S != nil {
			_ = f.S.View(ctx, func(tx *store.Tx) error { var err error; sum, err = tx.FolderState(d, id); return err })
		}
		return folderState(it.Pinned, sum)
	}
	if f.C != nil {
		if n, full, err := f.C.Cached(ctx, it); err == nil {
			switch {
			case full && it.Pinned:
				return "pinned"
			case full:
				return "available"
			case n > 0:
				return "partial"
			}
		}
	}
	return "online"
}

// folderState is a folder's user.sell.state, as OneDrive's own folder emblems: a conflict or a change not
// uploaded anywhere inside first, then always kept, then all here / something only in the cloud.
func folderState(pinned bool, s store.FolderSum) string {
	switch {
	case s.Conflicts > 0:
		return "conflict"
	case s.Changing > 0:
		return "dirty"
	case pinned:
		return "pinned"
	case s.Files > 0 && s.NotHere == 0:
		return "available"
	}
	return "online"
}

// xattr is one user.sell.* value; ok false for another name. (Only the one asked: a folder's state adds up
// all it holds, so asking user.sell.pinned must not pay for it.)
func (n *node) xattr(ctx context.Context, attr string) (string, bool, syscall.Errno) {
	if attr != XattrState && attr != XattrPinned {
		return "", false, 0
	}
	it, errno := n.item(ctx)
	if errno != 0 || it == nil {
		return "", false, errno
	}
	if attr == XattrPinned {
		if it.Pinned {
			return "1", true, 0
		}
		return "0", true, 0
	}
	if !it.Dir {
		return n.fsys.State(ctx, it), true, 0
	}
	return n.fsys.folderStateCached(ctx, it), true, 0
}

// folderStateCached: a folder's state, kept until the database changes (or a moment while it keeps
// changing) — getxattr asks twice (the size, then the value) and a file manager asks again on every
// redraw; adding up a big folder is a walk of everything it holds (the drive's root: 0.6 s — audit
// 6.159.10 P5-4).
func (f *FS) folderStateCached(ctx context.Context, it *store.Item) string {
	key := it.DriveID + "\x00" + it.ID
	now := time.Now()
	w := f.S.Writes() // (before reading: a write meanwhile makes it read again next time)
	if v, ok := f.folderCache.Load(key); ok {
		if c := v.(folderCached); c.writes == w || now.Sub(c.at) < folderTTL {
			return c.state
		}
	}
	st := f.State(ctx, it)
	f.folderCache.Store(key, folderCached{st, now, w})
	// (an entry read before the database last changed and older than folderTTL is never served again:
	// dropped, or every folder ever asked stayed — P5-7)
	if last := f.folderPruned.Load(); now.UnixNano()-last > int64(time.Minute) && f.folderPruned.CompareAndSwap(last, now.UnixNano()) {
		f.folderCache.Range(func(k, v any) bool {
			if c := v.(folderCached); c.writes != w && now.Sub(c.at) >= folderTTL {
				f.folderCache.Delete(k)
			}
			return true
		})
	}
	return st
}

type folderCached struct {
	state  string
	at     time.Time
	writes int64 // the store's writes when read
}

const folderTTL = 2 * time.Second

// Getxattr serves user.sell.*.
func (n *node) Getxattr(ctx context.Context, attr string, dest []byte) (uint32, syscall.Errno) {
	v, ok, errno := n.xattr(ctx, attr)
	if errno != 0 {
		return 0, errno
	}
	if !ok {
		return 0, syscall.ENODATA
	}
	if len(dest) == 0 {
		return uint32(len(v)), 0
	}
	if len(dest) < len(v) {
		return uint32(len(v)), syscall.ERANGE
	}
	return uint32(copy(dest, v)), 0
}

// Listxattr lists user.sell.*.
func (n *node) Listxattr(ctx context.Context, dest []byte) (uint32, syscall.Errno) {
	list := XattrState + "\x00" + XattrPinned + "\x00"
	if len(dest) == 0 {
		return uint32(len(list)), 0
	}
	if len(dest) < len(list) {
		return uint32(len(list)), syscall.ERANGE
	}
	return uint32(copy(dest, list)), 0
}

// Statfs reports the drive's quota (df).
func (n *node) Statfs(ctx context.Context, out *fuse.StatfsOut) syscall.Errno {
	const bsize = 4096
	out.Bsize, out.Frsize, out.NameLen = bsize, bsize, 255
	if n.fsys.Quota != nil {
		total, used := n.fsys.Quota()
		out.Blocks = uint64(total / bsize)
		free := uint64(max(total-used, 0) / bsize)
		out.Bfree, out.Bavail = free, free
	}
	return 0
}

// OnForget: the kernel dropped the inode, nothing to invalidate for it any more.
func (n *node) OnForget() {
	n.fsys.mu.Lock()
	if n.fsys.nodes[n.StableAttr().Ino] == &n.Inode {
		delete(n.fsys.nodes, n.StableAttr().Ino)
	}
	n.fsys.mu.Unlock()
}

func (f *FS) known(ino uint64) *fs.Inode {
	if ino == store.RootInode && f.root != nil {
		return &f.root.Inode
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.nodes[ino]
}

// dirIno is the inode of the folder the file system shows for parent (drive, id): the item itself, or the
// link of a shared folder.
func (f *FS) dirIno(tx *store.Tx, drive, id string) (uint64, error) {
	if id == "" {
		return 0, nil
	}
	p, err := tx.Get(drive, id)
	if err != nil || p == nil {
		return 0, err
	}
	if p.ParentID == "" && p.Inode != store.RootInode { // the top of a shared folder: shown by its link
		if l, err := tx.Link(drive, id); err != nil || l != nil {
			if l == nil {
				return 0, err
			}
			return l.Inode, err
		}
	}
	return p.Inode, nil
}

// Invalidate tells the kernel what a delta sync changed (call it after the commit, as delta.OnCommit does).
func (f *FS) Invalidate(changes []delta.Change) {
	type entry struct {
		dir  uint64
		name string
	}
	var entries []entry
	_ = f.S.View(context.Background(), func(tx *store.Tx) error {
		for _, c := range changes {
			if c.OldName != "" {
				if d, err := f.dirIno(tx, c.OldParentDrive, c.OldParentID); err == nil && d != 0 {
					entries = append(entries, entry{d, c.OldName})
				}
			}
			if c.Name != "" && (c.Name != c.OldName || c.ParentID != c.OldParentID) {
				if d, err := f.dirIno(tx, c.ParentDrive, c.ParentID); err == nil && d != 0 {
					entries = append(entries, entry{d, c.Name}) // (drops a cached "no such file")
				}
			}
		}
		return nil
	})
	for _, e := range entries {
		if dir := f.known(e.dir); dir != nil {
			dir.NotifyEntry(e.name)
		}
	}
	for _, c := range changes {
		if in := f.known(c.Ino); in != nil {
			if c.Content {
				in.NotifyContent(0, 0) // attributes and every cached page
			} else {
				in.NotifyContent(-1, 0) // attributes only
			}
		}
	}
}
