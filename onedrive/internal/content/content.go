// Package content keeps file contents on this machine as sparse cache files, one per item, filled block by
// block as they are read: a read downloads only the missing blocks it needs (one Range request per run of
// missing blocks) plus a few ahead in the background, never the whole file because a file manager looked at
// it. Which blocks are present is in the store (cache_files), written only after the data is synced to disk;
// once every block is there the file's hash is checked once (docs/6.159.1-onedrive-design.md,
// decision 3; trap 4). Reads of blocks already here never wait for a download of other blocks.
package content

import (
	"context"
	crand "crypto/rand"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"sell-onedrive/internal/remote"
	"sell-onedrive/internal/store"
)

var (
	// ErrOffline: the data is not on this machine and the network is down.
	ErrOffline = errors.New("content: not on this machine and offline")
	// ErrBroken: the connection broke or stalled mid-download (tried again; what came whole is kept).
	ErrBroken = errors.New("content: the connection broke mid-download")
	// ErrCorrupt: the downloaded content does not match the file's hash (the cache was dropped).
	ErrCorrupt = errors.New("content: downloaded data does not match the file's hash")
)

// DefaultBlockSize is the unit of caching and downloading.
const DefaultBlockSize = 1 << 20

// Cache serves file contents from the cache directory, downloading what is missing.
type Cache struct {
	dir       string
	s         *store.Store
	g         remote.Drive
	blockSize int64
	readAhead int64
	maxRun    int64
	stall     time.Duration

	base    context.Context // downloads run on it, not on a reader's context
	cancel  context.CancelFunc
	bgMu    sync.Mutex
	bgDone  *sync.Cond // signalled when running drops to 0
	running int        // background goroutines (a counter, not a WaitGroup: Wait may run beside spawn)
	closed  bool

	mu       sync.Mutex
	inflight map[blockKey]*call
	held     map[[2]string]chan struct{} // items being replaced: no download starts (Hold)
	watch    map[[2]string]func(int64)   // HydrateProgress callbacks, per file
	touched  map[[2]string]time.Time     // last read recorded, per file
	pruned   time.Time                   // touched last tidied (at most each minute: P5-7)

	afterEnsure func() // tests: runs between a read's download and its open of the file
}

type blockKey struct {
	drive, id string
	block     int64
}

type call struct {
	done chan struct{}
	err  error
}

// Options tunes a Cache. Zero values take the defaults in brackets.
type Options struct {
	BlockSize int64 // [DefaultBlockSize]
	ReadAhead int64 // blocks fetched in the background after a read [4]; negative: none
	// MaxRun: blocks one request fetches at most [DefaultRunBytes / BlockSize]; each run is kept as it
	// comes in, so a broken connection loses at most one run (6.159.13)
	MaxRun int64
	// StallTimeout: a download with no byte for this long gives up (a dead connection) [DefaultStall]
	StallTimeout time.Duration
}

// DefaultRunBytes is the most one download request fetches; DefaultStall the longest wait for a byte.
const (
	DefaultRunBytes = 64 << 20
	DefaultStall    = 2 * time.Minute
)

// New returns a cache in dir (created 0700).
func New(dir string, s *store.Store, g remote.Drive, o Options) (*Cache, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	// backup tools skip what holds one (the contents are the cloud's — gigabytes); cleaners do not look here
	tag := filepath.Join(dir, "CACHEDIR.TAG")
	if _, err := os.Stat(tag); errors.Is(err, os.ErrNotExist) {
		_ = os.WriteFile(tag, []byte("Signature: 8a477f597d28d172789f06886806bc55\n# sell-onedrive: OneDrive file contents (what is not sent yet is in the drive too)\n"), 0o600)
	}
	if err := sameContents(dir, s); err != nil {
		return nil, err
	}
	if o.BlockSize <= 0 {
		o.BlockSize = DefaultBlockSize
	}
	if o.MaxRun <= 0 {
		o.MaxRun = max(DefaultRunBytes/o.BlockSize, 1)
	}
	if o.StallTimeout <= 0 {
		o.StallTimeout = DefaultStall
	}
	if o.ReadAhead == 0 {
		o.ReadAhead = 4
	} else if o.ReadAhead < 0 {
		o.ReadAhead = 0
	}
	ctx, cancel := context.WithCancel(context.Background())
	c := &Cache{dir: dir, s: s, g: g, blockSize: o.BlockSize, readAhead: o.ReadAhead, maxRun: o.MaxRun, stall: o.StallTimeout, base: ctx, cancel: cancel,
		inflight: map[blockKey]*call{}, touched: map[[2]string]time.Time{}}
	c.bgDone = sync.NewCond(&c.bgMu)
	return c, nil
}

// idName is the file in the folder of contents that says which one it is: moved with them (place copies it),
// so the records still tell of them after a move; another folder (the disk gone, the drive given a new one):
// another ID, and the records — blocks there that are not — are dropped (audit 6.160.8 R1-06).
const idName = ".sell-contents-id"

func sameContents(dir string, s *store.Store) error {
	if s == nil { // (tests: a cache with no records)
		return nil
	}
	p := filepath.Join(dir, idName)
	var id int64
	if b, err := os.ReadFile(p); err == nil {
		id, _ = strconv.ParseInt(strings.TrimSpace(string(b)), 10, 64)
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return s.Update(context.Background(), func(tx *store.Tx) error {
		known, err := tx.Meta(store.MetaContentsID)
		if err != nil {
			return err
		}
		if id != 0 && id == known {
			return nil
		}
		if id == 0 { // (a folder new, or from before the ID: given one)
			var b [8]byte
			if _, err := crand.Read(b[:]); err != nil {
				return err
			}
			id = int64(binary.BigEndian.Uint64(b[:]) >> 1)
			if err := os.WriteFile(p, []byte(strconv.FormatInt(id, 10)+"\n"), 0o600); err != nil {
				return err
			}
		}
		// (no ID known yet: the records are of this folder — the one used until now)
		if known != 0 {
			if err := tx.DropCaches(); err != nil {
				return err
			}
		}
		return tx.SetMeta(store.MetaContentsID, id)
	})
}

// Close stops background work (downloads, read-ahead, checks) and waits for it; reads after it fail.
func (c *Cache) Close() {
	c.bgMu.Lock()
	c.closed = true
	c.bgMu.Unlock()
	c.cancel()
	c.Wait()
}

// spawn runs f in the background unless the cache is closed (then it reports false).
func (c *Cache) spawn(f func()) bool {
	c.bgMu.Lock()
	defer c.bgMu.Unlock()
	if c.closed {
		return false
	}
	c.running++
	go func() {
		defer func() {
			c.bgMu.Lock()
			if c.running--; c.running == 0 {
				c.bgDone.Broadcast()
			}
			c.bgMu.Unlock()
		}()
		f()
	}()
	return true
}

// Wait waits until no background work runs (tests; Close).
func (c *Cache) Wait() {
	c.bgMu.Lock()
	for c.running > 0 {
		c.bgDone.Wait()
	}
	c.bgMu.Unlock()
}

// Path is where an item's content is cached.
// key names the content a cache file holds (kept in its CTag field): the hash when known, else the cTag.
// Not the cTag alone — a version restored on OneDrive has other bytes under the same cTag and size.
func key(it *store.Item) string {
	if it.QuickXor != "" {
		return "q:" + it.QuickXor
	}
	return it.CTag
}

// holds: the cache file has the item's content. A record from before key (its cTag; 6.159.11.5) counts
// too: record rewrites it — the whole cache is not thrown away on an update.
func holds(rec *store.CacheFile, it *store.Item) bool {
	return rec != nil && (rec.CTag == key(it) || (rec.CTag == it.CTag && !strings.HasPrefix(rec.CTag, "q:")))
}

func (c *Cache) Path(driveID, id string) string {
	return filepath.Join(c.dir, url.PathEscape(driveID), url.PathEscape(id))
}

// record returns the cache record for the item's current content, starting a new one (and dropping the old
// file) when the content changed in the cloud.
func (c *Cache) record(ctx context.Context, it *store.Item) (*store.CacheFile, error) {
	var rec *store.CacheFile
	if err := c.s.View(ctx, func(tx *store.Tx) (err error) { rec, err = tx.GetCache(it.DriveID, it.ID); return }); err != nil {
		return nil, err
	}
	if rec != nil && rec.CTag == key(it) && rec.Size == it.Size { // the usual case: no write transaction
		return rec, nil
	}
	err := c.s.Update(ctx, func(tx *store.Tx) error {
		r, err := tx.GetCache(it.DriveID, it.ID)
		if err != nil {
			return err
		}
		if cur, err := tx.Get(it.DriveID, it.ID); err != nil {
			return err
		} else if cur != nil && Local(cur) { // never drop the only true copy (a stale caller's item)
			return errors.New("content: the file was changed here meanwhile")
		}
		if holds(r, it) && r.Size == it.Size {
			if r.CTag != key(it) { // (a record from before key: its name brought up to date)
				r.CTag = key(it)
				if err := tx.PutCache(r); err != nil {
					return err
				}
			}
			rec = r
			return nil
		}
		if err := os.Remove(c.Path(it.DriveID, it.ID)); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
		rec = &store.CacheFile{DriveID: it.DriveID, ID: it.ID, CTag: key(it), Size: it.Size}
		return tx.PutCache(rec)
	})
	return rec, err
}

// CachedIn is Cached inside the caller's transaction (one transaction per file-system call).
func (c *Cache) CachedIn(tx *store.Tx, it *store.Item) (int64, bool, error) {
	if Local(it) {
		return it.Size, false, nil
	}
	rec, err := tx.GetCache(it.DriveID, it.ID)
	if err != nil || !holds(rec, it) {
		return 0, false, err
	}
	return min(rec.Count()*c.blockSize, it.Size), rec.Verified, nil
}

// Hydrate makes the whole content present (before a change: an upload sends the whole file).
func (c *Cache) Hydrate(ctx context.Context, it *store.Item) error {
	return c.HydrateProgress(ctx, it, nil)
}

// HydrateProgress is Hydrate telling fn each time bytes come in (how many more); fn may be nil.
func (c *Cache) HydrateProgress(ctx context.Context, it *store.Item, fn func(n int64)) error {
	if it.Size == 0 || Local(it) {
		return nil
	}
	if fn != nil {
		k := [2]string{it.DriveID, it.ID}
		c.mu.Lock()
		if c.watch == nil {
			c.watch = map[[2]string]func(int64){}
		}
		c.watch[k] = fn
		c.mu.Unlock()
		defer func() {
			c.mu.Lock()
			delete(c.watch, k)
			c.mu.Unlock()
		}()
	}
	for try := 0; ; try++ {
		if err := c.ensure(ctx, it, 0, c.blocks(it.Size)-1); err != nil {
			return err
		}
		whole := false
		if err := c.s.View(ctx, func(tx *store.Tx) (err error) { whole, err = c.WholeIn(tx, it); return }); err != nil || whole {
			return err
		}
		if try == 2 { // (dropped each time: full cache, or a content that fails its hash)
			return ErrCorrupt
		}
	}
}

// WholeIn reports, inside the caller's transaction, whether every byte of the item's version is in its
// cache file: what must hold where it becomes the true copy (a change here uploads all of it). The cache
// can be dropped any time before that transaction — Hydrate alone does not promise it.
func (c *Cache) WholeIn(tx *store.Tx, it *store.Item) (bool, error) {
	if it.Size == 0 {
		return true, nil
	}
	rec, err := tx.GetCache(it.DriveID, it.ID)
	if err != nil || !holds(rec, it) || rec.Count() < c.blocks(it.Size) {
		return false, err
	}
	_, err = os.Stat(c.Path(it.DriveID, it.ID))
	if errors.Is(err, os.ErrNotExist) {
		return false, nil
	}
	return err == nil, err
}

// A cache file can be dropped at any time (over the limit, freed, failed its hash) and made again by the
// next download, and a file just made is all holes. So what a file holds is told by its record only while
// it is still the one at its path:
//   - files are dropped and made inside write transactions, with their record (openCache);
//   - a download records its blocks only if its file is still there (download);
//   - a read takes the bytes only of blocks recorded for the very file it opened (backed).

// current reports whether f is the file at the item's path now.
func (c *Cache) current(it *store.Item, f *os.File) bool {
	a, err := f.Stat()
	if err != nil {
		return false
	}
	b, err := os.Stat(c.Path(it.DriveID, it.ID))
	return err == nil && os.SameFile(a, b)
}

// backed reports whether f, opened just before, holds the blocks first..last.
func (c *Cache) backed(ctx context.Context, it *store.Item, f *os.File, first, last int64) (bool, error) {
	var rec *store.CacheFile
	if err := c.s.View(ctx, func(tx *store.Tx) (err error) { rec, err = tx.GetCache(it.DriveID, it.ID); return }); err != nil || !holds(rec, it) {
		return false, err
	}
	for b := first; b <= last; b++ {
		if !rec.Has(b) {
			return false, nil
		}
	}
	return c.current(it, f), nil
}

// openCache opens the item's cache file for a download, making it (its record then starts empty). nil: the
// content changed meanwhile, there is nothing to download into.
func (c *Cache) openCache(ctx context.Context, it *store.Item) (*os.File, error) {
	p := c.Path(it.DriveID, it.ID)
	f, err := os.OpenFile(p, os.O_RDWR, 0o600)
	if !errors.Is(err, os.ErrNotExist) {
		return f, err
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return nil, err
	}
	err = c.s.Update(ctx, func(tx *store.Tx) error {
		f = nil
		rec, err := tx.GetCache(it.DriveID, it.ID)
		if err != nil {
			return err
		}
		if cur, err := tx.Get(it.DriveID, it.ID); err != nil || (cur != nil && Local(cur)) {
			return err
		}
		if rec != nil && !holds(rec, it) {
			return nil
		}
		if f, err = os.OpenFile(p, os.O_RDWR, 0o600); !errors.Is(err, os.ErrNotExist) { // (another download made it)
			return err
		}
		if err := tx.PutCache(&store.CacheFile{DriveID: it.DriveID, ID: it.ID, CTag: key(it), Size: it.Size}); err != nil {
			return err
		}
		f, err = os.OpenFile(p, os.O_RDWR|os.O_CREATE, 0o600)
		return err
	})
	if err != nil && f != nil {
		f.Close()
		f = nil
	}
	return f, err
}

// watched is the progress callback of the item's HydrateProgress, or nil.
func (c *Cache) watched(it *store.Item) func(int64) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.watch[[2]string{it.DriveID, it.ID}]
}

// Settle waits for every download of the item in progress. Call it after marking the item changed here
// and before writing its file: a download that began earlier must not write old bytes over new ones.
// Hold waits for the item's downloads under way, and starts none until release is called: its file is
// about to be replaced (an editor's safe-save) — a download opening it after would write the cloud's
// old bytes over the new content (audit 6.159.10 F-15).
func (c *Cache) Hold(ctx context.Context, it *store.Item) (release func(), err error) {
	k := [2]string{it.DriveID, it.ID}
	for {
		c.mu.Lock()
		if c.held == nil {
			c.held = map[[2]string]chan struct{}{}
		}
		ch := c.held[k]
		if ch == nil {
			mine := make(chan struct{})
			c.held[k] = mine
			c.mu.Unlock()
			release = func() {
				c.mu.Lock()
				delete(c.held, k)
				c.mu.Unlock()
				close(mine)
			}
			if err := c.Settle(ctx, it); err != nil {
				release()
				return nil, err
			}
			return release, nil
		}
		c.mu.Unlock()
		select {
		case <-ch:
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
}

func (c *Cache) Settle(ctx context.Context, it *store.Item) error {
	for {
		var wait *call
		c.mu.Lock()
		for k, cl := range c.inflight {
			if k.drive == it.DriveID && k.id == it.ID {
				wait = cl
				break
			}
		}
		c.mu.Unlock()
		if wait == nil {
			return nil
		}
		select {
		case <-wait.done:
		case <-ctx.Done():
			return ctx.Err()
		}
	}
}

// MarkLocal records, in the caller's transaction, that the file here is whole and the true copy (the
// item is about to be, or is, changed here). The cache file must hold it.Size bytes.
func (c *Cache) MarkLocal(tx *store.Tx, it *store.Item) error {
	rec := &store.CacheFile{DriveID: it.DriveID, ID: it.ID, CTag: key(it), Size: it.Size}
	for b := range c.blocks(it.Size) {
		rec.Set(b)
	}
	return tx.PutCache(rec)
}

// MarkClean records, in the caller's transaction, that the file here is whole and is the cloud's version
// it.CTag (just uploaded): checked, available.
func (c *Cache) MarkClean(tx *store.Tx, it *store.Item) error {
	rec := &store.CacheFile{DriveID: it.DriveID, ID: it.ID, CTag: key(it), Size: it.Size, Verified: true}
	for b := range c.blocks(it.Size) {
		rec.Set(b)
	}
	return tx.PutCache(rec)
}

// Cached reports how many bytes of the item are on this machine and whether all of it is, checked.
func (c *Cache) Cached(ctx context.Context, it *store.Item) (int64, bool, error) {
	if Local(it) {
		return it.Size, false, nil
	}
	var rec *store.CacheFile
	err := c.s.View(ctx, func(tx *store.Tx) (err error) { rec, err = tx.GetCache(it.DriveID, it.ID); return })
	if err != nil || !holds(rec, it) {
		return 0, false, err
	}
	return min(rec.Count()*c.blockSize, it.Size), rec.Verified, nil
}

func (c *Cache) blocks(size int64) int64 { return (size + c.blockSize - 1) / c.blockSize }

// Local reports whether the copy here is the only true one (changed here, made here, or deleted in the
// cloud while changed): it is read as it is, never replaced from the cloud, never dropped.
func Local(it *store.Item) bool { return it.Dirty || it.Orphan || it.IsLocal() }

// ReadAt reads from the item's content at off, downloading the blocks it needs. It returns io.EOF only at
// or past the end of the file.
func (c *Cache) ReadAt(ctx context.Context, it *store.Item, p []byte, off int64) (int, error) {
	if off >= it.Size || len(p) == 0 {
		return 0, io.EOF
	}
	end := min(off+int64(len(p)), it.Size)
	if Local(it) {
		f, err := os.Open(c.Path(it.DriveID, it.ID))
		if err != nil {
			return 0, err
		}
		defer f.Close()
		n, err := f.ReadAt(p[:end-off], off)
		if errors.Is(err, io.EOF) && n > 0 {
			err = nil
		}
		return n, err
	}
	first, last := off/c.blockSize, (end-1)/c.blockSize
	// The file can go between the download and the open: the download that completed it starts its hash
	// check, which drops a file that fails (CI: "open …: no such file or directory"). Downloaded again,
	// a few times; still dropped → the content does not match its hash.
	var f *os.File
	for try := 0; ; try++ {
		if err := c.ensure(ctx, it, first, last); err != nil {
			return 0, err
		}
		if c.afterEnsure != nil {
			c.afterEnsure()
		}
		var err error
		if f, err = os.Open(c.Path(it.DriveID, it.ID)); err == nil {
			ok, err := c.backed(ctx, it, f, first, last)
			if ok {
				break
			}
			f.Close() // dropped and made again since: holes
			if err != nil {
				return 0, err
			}
		} else if !errors.Is(err, os.ErrNotExist) {
			return 0, err
		}
		if try == readRetries {
			return 0, ErrCorrupt
		}
	}
	defer f.Close()
	if c.readAhead > 0 && last+1 < c.blocks(it.Size) {
		from, to := last+1, min(last+c.readAhead, c.blocks(it.Size)-1)
		item := *it
		c.spawn(func() { _ = c.ensure(c.base, &item, from, to) })
	}
	n, err := f.ReadAt(p[:end-off], off)
	if errors.Is(err, io.EOF) && int64(n) == end-off {
		err = nil
	}
	c.touch(it)
	return n, err
}

// readRetries: downloads again of a file dropped between a read's download and its open (ReadAt).
const readRetries = 5

// touchEvery: a file's read is recorded at most this often (it is a write transaction).
const touchEvery = 10 * time.Minute

// touch records a read for the LRU, at most every touchEvery per file.
func (c *Cache) touch(it *store.Item) {
	k, now := [2]string{it.DriveID, it.ID}, time.Now()
	c.mu.Lock()
	if now.Sub(c.touched[k]) < touchEvery {
		c.mu.Unlock()
		return
	}
	c.touched[k] = now
	// (an entry older than touchEvery stops nothing: dropped, or every file ever read stayed — P5-7)
	if len(c.touched) > 1024 && now.Sub(c.pruned) > time.Minute {
		c.pruned = now
		for key, at := range c.touched {
			if now.Sub(at) >= touchEvery {
				delete(c.touched, key)
			}
		}
	}
	c.mu.Unlock()
	c.spawn(func() {
		_ = c.s.Update(c.base, func(tx *store.Tx) error { return tx.TouchCache(it.DriveID, it.ID, now) })
	})
}

// downloading reports whether blocks of the file are coming in.
func (c *Cache) downloading(drive, id string) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	for k := range c.inflight {
		if k.drive == drive && k.id == id {
			return true
		}
	}
	return false
}

// GC keeps what may be freed (pinned files and those not sent yet are not counted: they stay anyway) under
// limit bytes, freeing the least recently read files not inUse, down to 90 % of it; the cache of an item gone from the cloud is kept keepGone, then dropped.
// It returns the bytes freed.
func (c *Cache) GC(ctx context.Context, limit int64, keepGone time.Duration, inUse func(drive, id string) bool) (int64, error) {
	var ents []store.CacheEntry
	if err := c.s.View(ctx, func(tx *store.Tx) (err error) { ents, err = tx.CacheEntries(); return }); err != nil {
		return 0, err
	}
	now, freed, total := time.Now(), int64(0), int64(0)
	for _, e := range ents {
		size := e.Blocks * c.blockSize
		switch {
		case e.Keep:
		case e.HasItem:
			total += size
		case e.Gone.IsZero():
			total += size
			_ = c.s.Update(ctx, func(tx *store.Tx) error { return tx.MarkGone(e.DriveID, e.ID, now) })
		case now.Sub(e.Gone) > keepGone:
			if err := c.s.Update(ctx, func(tx *store.Tx) error {
				if err := os.Remove(c.Path(e.DriveID, e.ID)); err != nil && !errors.Is(err, os.ErrNotExist) {
					return err
				}
				return tx.DeleteCache(e.DriveID, e.ID)
			}); err != nil {
				return freed, err
			}
			freed += size
		default:
			total += size
		}
	}
	if limit <= 0 || total <= limit {
		return freed, nil
	}
	target := limit / 10 * 9
	var pick []*store.Item // least recently read first, enough to come under the target
	size := map[[2]string]int64{}
	left := total
	_ = c.s.View(ctx, func(tx *store.Tx) error {
		for _, e := range ents {
			if left <= target {
				break
			}
			if !e.HasItem || e.Keep || c.downloading(e.DriveID, e.ID) || (inUse != nil && inUse(e.DriveID, e.ID)) {
				continue
			}
			if it, err := tx.Get(e.DriveID, e.ID); err == nil && it != nil {
				pick = append(pick, it)
				size[[2]string{e.DriveID, e.ID}] = e.Blocks * c.blockSize
				left -= e.Blocks * c.blockSize
			}
		}
		return nil
	})
	done, err := c.FreeMany(ctx, pick, nil) // (in batches — audit 6.159.10 P5-5)
	for _, it := range done {
		freed += size[[2]string{it.DriveID, it.ID}]
	}
	return freed, err
}

// ensure makes blocks first..last present: runs of missing blocks nobody is fetching are downloaded here,
// blocks another reader is fetching are waited for.
func (c *Cache) ensure(ctx context.Context, it *store.Item, first, last int64) error {
	rec, err := c.record(ctx, it)
	if err != nil {
		return err
	}
	var mine [][2]int64 // runs this call downloads
	var waits []*call
	c.mu.Lock()
	if ch := c.held[[2]string{it.DriveID, it.ID}]; ch != nil { // being replaced (Hold): read what it holds after — F-15
		c.mu.Unlock()
		select {
		case <-ch:
		case <-ctx.Done():
			return ctx.Err()
		}
		return c.ensure(ctx, it, first, last)
	}
	for b := first; b <= last; b++ {
		if rec.Has(b) {
			continue
		}
		k := blockKey{it.DriveID, it.ID, b}
		if cl := c.inflight[k]; cl != nil {
			waits = append(waits, cl)
			continue
		}
		c.inflight[k] = &call{done: make(chan struct{})}
		if n := len(mine); n > 0 && mine[n-1][1] == b-1 && b-mine[n-1][0] < c.maxRun {
			mine[n-1][1] = b
		} else {
			mine = append(mine, [2]int64{b, b})
		}
	}
	c.mu.Unlock()

	for i, run := range mine {
		// the download runs on the cache's context: a reader giving up must not fail the others waiting
		done := make(chan error, 1)
		item := *it
		if !c.spawn(func() { done <- c.download(&item, run[0], run[1]) }) {
			c.finish(it, run[0], run[1], context.Canceled)
			done <- context.Canceled
		}
		var derr error
		select {
		case derr = <-done:
		case <-ctx.Done(): // (the download goes on and releases its blocks when it ends)
			derr = ctx.Err()
		}
		if derr != nil {
			for _, r := range mine[i+1:] { // claimed, never started: release them
				c.finish(it, r[0], r[1], derr)
			}
			return derr
		}
	}
	for _, cl := range waits {
		select {
		case <-cl.done:
			if cl.err != nil {
				return cl.err
			}
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	return nil
}

// finish releases the blocks of a run with the download's result.
func (c *Cache) finish(it *store.Item, from, to int64, err error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	for b := from; b <= to; b++ {
		k := blockKey{it.DriveID, it.ID, b}
		if cl := c.inflight[k]; cl != nil {
			cl.err = err
			close(cl.done)
			delete(c.inflight, k)
		}
	}
}

// download fetches blocks from..to with one Range request and writes them into the sparse cache file;
// the blocks are marked present only after the file is synced.
func (c *Cache) download(it *store.Item, from, to int64) (err error) {
	defer func() { c.finish(it, from, to, err) }()
	// no overall deadline (a run may take long on a slow line): a stall watchdog instead (6.159.13)
	ctx, cancel := context.WithCancel(c.base)
	defer cancel()
	start, end := from*c.blockSize, min((to+1)*c.blockSize, it.Size) // [start, end)
	body, err := c.g.Open(ctx, remote.Ref{DriveID: it.DriveID, ID: it.ID}, start, end)
	if remote.IsOffline(err) {
		return fmt.Errorf("%w: %v", ErrOffline, err)
	}
	if err != nil {
		return err
	}
	defer body.Close()
	at := start
	if body.Whole { // the range was ignored: the whole file comes, keep all of it
		at, from, to, end = 0, 0, c.blocks(it.Size)-1, it.Size
	}
	f, err := c.openCache(ctx, it)
	if err != nil || f == nil {
		return err
	}
	defer f.Close()
	wd := &watchdog{r: body, cancel: cancel, after: c.stall}
	wd.arm()
	_, down := c.g.Limits()
	n, err := io.Copy(&offsetWriter{f: f, off: at, report: c.watched(it)}, io.LimitReader(down.Reader(ctx, wd), end-at))
	wd.stop()
	if err != nil {
		switch {
		case wd.fired():
			return fmt.Errorf("%w: no data for %v", ErrBroken, c.stall)
		case c.base.Err() != nil:
			return c.base.Err()
		}
		return fmt.Errorf("%w: %v", ErrBroken, err)
	}
	if n != end-at {
		return fmt.Errorf("content: short download: %d of %d bytes", n, end-at)
	}
	if err := f.Sync(); err != nil {
		return err
	}
	complete := false
	err = c.s.Update(ctx, func(tx *store.Tx) error {
		rec, err := tx.GetCache(it.DriveID, it.ID)
		if err != nil || !holds(rec, it) { // the content changed meanwhile: these bytes are void
			return err
		}
		if cur, err := tx.Get(it.DriveID, it.ID); err != nil || (cur != nil && Local(cur)) {
			return err // changed here while this downloaded: the local file is the truth now
		}
		if !c.current(it, f) { // dropped meanwhile: the bytes went with it (the caller asks again)
			return nil
		}
		for b := from; b <= to; b++ {
			rec.Set(b)
		}
		complete = rec.Count() >= c.blocks(it.Size) && !rec.Verified
		return tx.PutCache(rec)
	})
	if err == nil && complete {
		item := *it
		c.spawn(func() { _ = c.verify(&item) })
	}
	return err
}

// watchdog cancels a download when its body gives no byte for after (a dead connection: TCP would retry
// for a quarter of an hour, and HTTP/2 holds every other request behind it).
type watchdog struct {
	r      io.Reader
	cancel context.CancelFunc
	after  time.Duration
	mu     sync.Mutex
	t      *time.Timer
	gone   bool
}

func (w *watchdog) arm() {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.t = time.AfterFunc(w.after, func() {
		w.mu.Lock()
		w.gone = true
		w.mu.Unlock()
		w.cancel()
	})
}

func (w *watchdog) Read(p []byte) (int, error) {
	n, err := w.r.Read(p)
	if n > 0 {
		w.mu.Lock()
		if !w.gone {
			w.t.Reset(w.after)
		}
		w.mu.Unlock()
	}
	return n, err
}

func (w *watchdog) stop() {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.t.Stop()
}

func (w *watchdog) fired() bool {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.gone
}

type offsetWriter struct {
	f      *os.File
	off    int64
	report func(int64) // (nil: nobody watches)
}

func (w *offsetWriter) Write(p []byte) (int, error) {
	n, err := w.f.WriteAt(p, w.off)
	w.off += int64(n)
	if w.report != nil && n > 0 {
		w.report(int64(n))
	}
	return n, err
}

// verify checks a complete cache file against the item's hash: a match marks it verified and the
// item available; a mismatch drops the cache (it will be downloaded again).
func (c *Cache) verify(it *store.Item) error {
	ok := true
	if it.QuickXor != "" {
		f, err := os.Open(c.Path(it.DriveID, it.ID))
		if err != nil {
			return err
		}
		h := c.g.NewHash()
		_, err = io.Copy(h, remote.ContextReader(c.base, io.LimitReader(f, it.Size))) // (stops with Close: U1)
		f.Close()
		if err != nil {
			return err
		}
		ok = h.Text() == it.QuickXor
	}
	return c.s.Update(c.base, func(tx *store.Tx) error {
		rec, err := tx.GetCache(it.DriveID, it.ID)
		if err != nil || !holds(rec, it) {
			return err
		}
		cur, err := tx.Get(it.DriveID, it.ID)
		if err != nil {
			return err
		}
		if cur != nil && Local(cur) { // changed here meanwhile: the file is no longer the cloud's
			return nil
		}
		if !ok {
			if err := os.Remove(c.Path(it.DriveID, it.ID)); err != nil && !errors.Is(err, os.ErrNotExist) {
				return err
			}
			return tx.DeleteCache(it.DriveID, it.ID)
		}
		rec.Verified = true
		if err := tx.PutCache(rec); err != nil {
			return err
		}
		if cur != nil && key(cur) == key(it) && cur.Content != store.Available {
			cur.Content = store.Available
			return tx.Put(cur)
		}
		return nil
	})
}

// Free drops an item's cached content (a file changed here is never freed).
func (c *Cache) Free(ctx context.Context, it *store.Item) error {
	return c.s.Update(ctx, func(tx *store.Tx) error {
		if ok, err := c.freeIn(tx, it); err != nil || ok {
			return err
		}
		return fmt.Errorf("content: %s has local changes not uploaded yet", it.Name)
	})
}

// FreeBatch: items freed by one commit (audit 6.159.10 P5-5: one commit a file, ~5.6 ms each — a big
// folder took minutes, the write lock taken and given back between each).
const FreeBatch = 300

// FreeMany frees items in batches, then is called for each in the same commit (also: what goes with it);
// it returns those freed — the others are changed here (the only copy: kept).
func (c *Cache) FreeMany(ctx context.Context, items []*store.Item, also func(tx *store.Tx, it *store.Item) error) ([]*store.Item, error) {
	var freed []*store.Item
	for len(items) > 0 {
		n := min(len(items), FreeBatch)
		var done []*store.Item
		err := c.s.Update(ctx, func(tx *store.Tx) error {
			done = done[:0]
			for _, it := range items[:n] {
				ok, err := c.freeIn(tx, it)
				if err != nil {
					return err
				}
				if !ok {
					continue
				}
				if also != nil {
					if err := also(tx, it); err != nil {
						return err
					}
				}
				done = append(done, it)
			}
			return nil
		})
		if err != nil {
			return freed, err
		}
		freed = append(freed, done...)
		items = items[n:]
	}
	return freed, nil
}

// freeIn frees one item in tx; false when it is changed here (the only copy: never freed).
func (c *Cache) freeIn(tx *store.Tx, it *store.Item) (bool, error) {
	cur, err := tx.Get(it.DriveID, it.ID)
	if err != nil {
		return false, err
	}
	if cur != nil && Local(cur) { // (changed, orphaned or made here: the only copy — audit 6.159.10 F-18)
		return false, nil
	}
	if err := os.Remove(c.Path(it.DriveID, it.ID)); err != nil && !errors.Is(err, os.ErrNotExist) {
		return false, err
	}
	if cur != nil && cur.Content != store.Online {
		cur.Content = store.Online
		if err := tx.Put(cur); err != nil {
			return false, err
		}
	}
	return true, tx.DeleteCache(it.DriveID, it.ID)
}
