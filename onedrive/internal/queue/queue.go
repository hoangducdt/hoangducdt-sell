// Package queue sends the changes made here to the cloud, oldest first: folders made here (POST children),
// file contents (PUT up to 4 MiB, upload sessions above — chunks of a multiple of 320 KiB, resumed after
// errors and restarts), renames / moves (PATCH) and deletions (DELETE). Before replacing a file it checks
// the cloud's cTag against the one the change was made from: different means the cloud changed too, and
// both are kept (the change here becomes "name (conflict <host> <date>).ext"). An item made here gets its
// cloud ID (Rekey) and keeps its inode. Offline stops a run; other failures wait longer each time
// (docs/6.159.1-onedrive-design.md, decisions 2, 4, 6; traps 5, 6, 10, 12).
package queue

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"path"
	"strconv"
	"strings"
	"sync"
	"time"

	"sell-onedrive/internal/auth"
	"sell-onedrive/internal/content"
	"sell-onedrive/internal/delta"
	"sell-onedrive/internal/graph"
	"sell-onedrive/internal/names"
	"sell-onedrive/internal/quickxor"
	"sell-onedrive/internal/store"
)

// ErrQuota: the drive is full (507); uploads wait.
var ErrQuota = errors.New("queue: OneDrive is full")

// Runner works through the queue.
type Runner struct {
	G *graph.Client
	S *store.Store
	C *content.Cache
	// Writing reports a file open for writing here: its upload waits until it is closed.
	Writing func(ino uint64) bool
	// OnChange gets what a run changed, for the file system to tell the kernel.
	OnChange func([]delta.Change)
	// Host names this machine in conflict copies.
	Host string
	// OnProgress, if set, follows transfers: done == total when one ends.
	OnProgress func(it *store.Item, kind string, done, total int64)

	ChunkSize int64 // upload session chunk, a multiple of 320 KiB [10 MiB]
	// DeleteLimit: more items than this to delete in the cloud (folders counted with what is in them) and
	// the deletions wait for a confirmation (store.MetaDeletesConfirmed) [200].
	DeleteLimit int
	// DownloadBudget: how long a round starts pinned files' downloads; then those under way stop (what
	// came whole is kept) and the round ends, so its delta is not held for hours behind a large pin
	// (6.159.13). 0: no limit.
	DownloadBudget time.Duration

	now func() time.Time

	// deletions sent lately (a deleter going file by file stays under the limit in each round — audit
	// 6.159.10 F-02): they count toward the limit for deleteWindow; a confirmation clears them
	recent        []sentDeletes
	lastConfirmed int64
	queueReads    int // the queue read whole (a test counts them: audit 6.159.10 P5-3)
}

type sentDeletes struct {
	at time.Time
	n  int
}

const deleteWindow = 10 * time.Minute

// guarded is what a round's guard decided about the queued deletions.
type guarded struct {
	held      int            // items held back (0: none)
	upTo      int64          // deletions queued after this one wait for the next round's guard
	confirmed int64          // deletions up to this one were confirmed
	covered   map[int64]bool // inside a folder whose deletion is queued: its DELETE takes them along
	counts    map[int64]int  // items each deletion removes
}

// Stats counts what a run did.
type Stats struct {
	Uploaded, Created, Moved, Deleted, Conflicts, Failed, Waiting int
	Held                                                          int // items whose deletion waits for a confirmation
	Downloaded                                                    int // pinned files made available here
	Deferred                                                      int // downloads the budget cut short: next round
}

const unit = 320 << 10

func (r *Runner) clock() time.Time {
	if r.now != nil {
		return r.now()
	}
	return time.Now()
}

func (r *Runner) chunk() int64 {
	c := r.ChunkSize
	if c <= 0 {
		c = 32 * unit // 10 MiB
	}
	return max(c/unit, 1) * unit
}

// outcome of one operation.
type outcome int

const (
	done   outcome = iota // finished (dequeued)
	later                 // waits for something else this run (parent not in the cloud yet, file open)
	failed                // failed: tried again after a delay
)

// Parallel: file transfers (uploads, downloads) in flight at once, as OneDrive's own — one after another a
// folder of small files took minutes. Structure changes (mkdir, move, delete) still run alone, with
// nothing else in flight, so their order holds.
const Parallel = 4

func (s *Stats) add(o Stats) {
	s.Uploaded += o.Uploaded
	s.Created += o.Created
	s.Moved += o.Moved
	s.Deleted += o.Deleted
	s.Conflicts += o.Conflicts
	s.Failed += o.Failed
	s.Waiting += o.Waiting
	s.Downloaded += o.Downloaded
	s.Deferred += o.Deferred
}

// a file's contents moving: may run beside others
func parallel(t *store.Transfer) bool {
	return t.Kind == store.KindUpload || t.Kind == store.KindDownload
}

type result struct {
	tr  store.Transfer
	out outcome
	err error
	st  Stats
}

// Run works until nothing more can be done now. Offline returns an error wrapping the network error.
func (r *Runner) Run(ctx context.Context) (Stats, error) {
	var st Stats
	skip := map[int64]bool{}
	waiting := map[int64]bool{} // waited for something: tried again once something else is done
	g, err := r.guard(ctx)
	if err != nil {
		return st, err
	}
	held := g.held
	st.Held = held
	inflight := map[int64]bool{}
	var q []store.Transfer // (the queue as read — pick, below)
	reload := true
	items := map[[2]string]bool{} // (an item never has two operations at once)
	results := make(chan result)
	var stop error // offline / cancelled: nothing new starts, what runs ends
	// downloads run on dl: the budget's end cancels it (DownloadBudget)
	dl, dlEnd := context.WithCancel(ctx)
	defer dlEnd()
	if r.DownloadBudget > 0 {
		defer time.AfterFunc(r.DownloadBudget, dlEnd).Stop()
	}
	spent := func() bool { return dl.Err() != nil && ctx.Err() == nil }
	handle := func(res result) {
		tr := res.tr
		delete(inflight, tr.ID)
		delete(items, [2]string{tr.DriveID, tr.ItemID})
		st.add(res.st)
		switch {
		case tr.Kind == store.KindDownload && res.err != nil && graph.IsCanceled(res.err) && spent():
			st.Deferred++ // (cut by the budget: neither failed nor waiting — the next round goes on)
			skip[tr.ID] = true
		case graph.IsOffline(res.err) || graph.IsCanceled(res.err) || errors.Is(res.err, auth.ErrNeedLogin):
			// (signed out: as offline — no failure, no back-off; it goes on once signed in — F-13)
			if stop == nil {
				stop = res.err
			}
		case errors.Is(res.err, ErrQuota):
			st.Failed++
			skip[tr.ID] = true
			r.fail(ctx, &tr, res.err, time.Hour)
		case res.err != nil || res.out == failed:
			st.Failed++
			skip[tr.ID] = true
			r.fail(ctx, &tr, res.err, 0)
		case res.out == later:
			st.Waiting++
			skip[tr.ID], waiting[tr.ID] = true, true
		default: // done: what waited (a parent made, a file closed) may go now
			if tr.Kind == store.KindDelete {
				r.recent = append(r.recent, sentDeletes{r.clock(), max(g.counts[tr.ID], 1)})
			}
			if tr.Kind == store.KindUpload && res.st.Uploaded > 0 { // sent, changed again meanwhile (still
				skip[tr.ID] = true // queued): the next round sends it — not again and again in this one (F-11)
			}
			for id := range waiting {
				delete(skip, id)
				delete(waiting, id)
				st.Waiting--
				reload = true // (dropped from the queue as read)
			}
		}
	}
	start := func(tr store.Transfer) {
		inflight[tr.ID] = true
		items[[2]string{tr.DriveID, tr.ItemID}] = true
		c := ctx
		if tr.Kind == store.KindDownload {
			c = dl
		}
		go func() {
			var s Stats
			out, err := r.one(c, &tr, &s)
			results <- result{tr: tr, out: out, err: err, st: s}
		}()
	}
	// the queue as read (audit 6.159.10 P5-3: read whole for each transfer started — n² rows a round): read
	// again when it runs out — what was queued meanwhile — or when something that waited may go; what can
	// no longer go in this round is dropped from it as it is met
	pick := func() *store.Transfer {
		if reload {
			reload = false
			r.queueReads++
			if err := r.S.View(ctx, func(tx *store.Tx) (err error) { q, err = tx.Queue(); return }); err != nil {
				stop = err
				return nil
			}
		}
		now := r.clock().UnixNano()
		keep := q[:0]
		first, firstDown := -1, -1
		for _, t := range q {
			if skip[t.ID] || (t.Kind == store.KindDelete && (t.ID > g.upTo || g.covered[t.ID] || (held > 0 && t.ID > g.confirmed))) {
				continue // done, failed, waiting; or a deletion queued after the guard, taken along by its folder, or held
			}
			keep = append(keep, t)
			if inflight[t.ID] || items[[2]string{t.DriveID, t.ItemID}] || t.NextTry > now {
				continue
			}
			if t.Kind != store.KindDownload && first < 0 { // changes made here go first…
				first = len(keep) - 1
			} else if t.Kind == store.KindDownload && firstDown < 0 && !spent() { // …then downloads of pinned files
				firstDown = len(keep) - 1
			}
		}
		q = keep
		i := first
		if i < 0 {
			i = firstDown
		}
		if i < 0 {
			return nil
		}
		t := q[i]
		return &t
	}
	for {
		var tr *store.Transfer
		if stop == nil && len(inflight) < Parallel {
			tr = pick()
			if tr == nil && stop == nil && !reload { // ran out: what was queued meanwhile
				reload = true
				tr = pick()
			}
			if tr != nil { // as it is now (the queue read may be older)
				var cur *store.Transfer
				if err := r.S.View(ctx, func(tx *store.Tx) (err error) { cur, err = tx.Transfer(tr.ID); return }); err != nil {
					stop, tr = err, nil
				} else if cur == nil { // done meanwhile (dropped with its item)
					skip[tr.ID] = true
					continue
				} else {
					tr = cur
				}
			}
			// a structure change waits until nothing is in flight (then runs alone); a transfer may join
			if tr != nil && !parallel(tr) && len(inflight) > 0 {
				tr = nil
			} else if tr != nil {
				start(*tr)
				if !parallel(tr) {
					handle(<-results) // (alone: done before anything else starts)
				}
				continue
			}
		}
		if len(inflight) == 0 {
			return st, stop
		}
		handle(<-results)
	}
}

// guard counts what the queued deletions would remove in the cloud (folders with all they hold). Over
// DeleteLimit — with the deletions sent in the last minutes — deletions not confirmed are held: a sync
// that went wrong, a mistaken rm -r (docs/6.159.1-onedrive-design.md, trap 3). The count is read only;
// the status's numbers are written when they change (audit 6.159.10 P5-2).
func (r *Runner) guard(ctx context.Context) (guarded, error) {
	limit := r.DeleteLimit
	if limit <= 0 {
		limit = 200
	}
	var g guarded
	var oldHeld, oldUpTo int64
	err := r.S.View(ctx, func(tx *store.Tx) error {
		dels, err := tx.Transfers(store.KindDelete)
		if err != nil {
			return err
		}
		if g.confirmed, err = tx.Meta(store.MetaDeletesConfirmed); err != nil {
			return err
		}
		if oldHeld, err = tx.Meta(store.MetaDeletesHeld); err != nil {
			return err
		}
		if oldUpTo, err = tx.Meta(store.MetaDeletesUpTo); err != nil {
			return err
		}
		var open []store.Transfer
		for _, d := range dels {
			g.upTo = max(g.upTo, d.ID)
			if d.ID > g.confirmed {
				open = append(open, d)
			}
		}
		total := 0
		if g.covered, g.counts, err = countDeletes(tx, dels); err != nil {
			return err
		}
		for _, d := range open {
			if !g.covered[d.ID] {
				total += g.counts[d.ID]
			}
		}
		if g.confirmed > r.lastConfirmed { // confirmed meanwhile: what went before is the user's choice
			r.recent, r.lastConfirmed = nil, g.confirmed
		}
		sent := 0
		keep := r.recent[:0]
		for _, x := range r.recent {
			if r.clock().Sub(x.at) < deleteWindow {
				keep = append(keep, x)
				sent += x.n
			}
		}
		r.recent = keep
		if total > 0 && total+sent > limit {
			g.held = total
		}
		return nil
	})
	if err != nil {
		return g, err
	}
	upTo := int64(0)
	if g.held > 0 {
		upTo = g.upTo
	}
	if int64(g.held) != oldHeld || upTo != oldUpTo {
		err = r.S.Update(ctx, func(tx *store.Tx) error {
			if err := tx.SetMeta(store.MetaDeletesHeld, int64(g.held)); err != nil {
				return err
			}
			return tx.SetMeta(store.MetaDeletesUpTo, upTo)
		})
	}
	return g, err
}

// countDeletes: which deletions sit inside a folder whose deletion is queued too (rm -r queues every
// file, then the folder: its one DELETE takes them along, and its subtree already counts them — a folder
// of 210 files was told as 421), and how many items each of the others removes.
func countDeletes(tx *store.Tx, dels []store.Transfer) (map[int64]bool, map[int64]int, error) {
	queued := make(map[[2]string]bool, len(dels))
	for _, d := range dels {
		queued[[2]string{d.DriveID, d.ItemID}] = true
	}
	covered, counts := map[int64]bool{}, make(map[int64]int, len(dels))
	for _, d := range dels {
		it, err := tx.Get(d.DriveID, d.ItemID)
		if err != nil {
			return nil, nil, err
		}
		self := it
		for i := 0; it != nil && it.ParentID != "" && i < 512; i++ {
			if queued[[2]string{it.ParentDrive, it.ParentID}] {
				covered[d.ID] = true
				break
			}
			if it, err = tx.Get(it.ParentDrive, it.ParentID); err != nil {
				return nil, nil, err
			}
		}
		if covered[d.ID] {
			continue
		}
		if self == nil { // gone already (its folder's DELETE took it): nothing more to remove
			counts[d.ID] = 0
			continue
		}
		counts[d.ID] = 1
		if self.Dir { // (a file is itself only: no subtree query)
			n, err := tx.Subtree(d.DriveID, d.ItemID)
			if err != nil {
				return nil, nil, err
			}
			counts[d.ID] = n
		}
	}
	return covered, counts, nil
}

// KeepDeletes drops the deletions not confirmed yet (a held mass deletion the user keeps, as OneDrive's own
// Restore): the items show again — their contents come back from the cloud when opened — and the changes
// say where, for the mount to drop its "no such file". It returns how many items came back.
func KeepDeletes(ctx context.Context, s *store.Store) (int, []delta.Change, error) {
	var changes []delta.Change
	err := s.Update(ctx, func(tx *store.Tx) error {
		dels, err := tx.Transfers(store.KindDelete)
		if err != nil {
			return err
		}
		confirmed, err := tx.Meta(store.MetaDeletesConfirmed)
		if err != nil {
			return err
		}
		for _, d := range dels {
			if d.ID <= confirmed {
				continue
			}
			if err := tx.Dequeue(d.DriveID, d.ItemID, store.KindDelete); err != nil {
				return err
			}
			it, err := tx.Get(d.DriveID, d.ItemID)
			if err != nil || it == nil {
				continue
			}
			it.LocalDeleted = false
			if err := tx.Put(it); err != nil {
				return err
			}
			changes = append(changes, delta.Change{Ino: it.Inode, ParentDrive: it.ParentDrive, ParentID: it.ParentID, Name: it.Name})
		}
		return tx.SetMeta(store.MetaDeletesHeld, 0)
	})
	return len(changes), changes, err
}

// ConfirmDeletes lets every deletion queued so far go, whatever their number (the command line); it
// returns how many items they remove.
func ConfirmDeletes(ctx context.Context, s *store.Store) (int, error) {
	return ConfirmDeletesUpTo(ctx, s, math.MaxInt64)
}

// DeletesShown is the last deletion counted in the held number the status shows (0: none held).
func DeletesShown(ctx context.Context, s *store.Store) int64 {
	var n int64
	_ = s.View(ctx, func(tx *store.Tx) (err error) { n, err = tx.Meta(store.MetaDeletesUpTo); return })
	return n
}

// ConfirmDeletesUpTo lets go the deletions queued up to upTo — the ones the user was shown (audit
// 6.159.10 F-R2-02: a notice of 4 let go the 9 deleted after it); it returns how many items they remove.
func ConfirmDeletesUpTo(ctx context.Context, s *store.Store, upTo int64) (int, error) {
	n := 0
	err := s.Update(ctx, func(tx *store.Tx) error {
		all, err := tx.Transfers(store.KindDelete)
		if err != nil || len(all) == 0 {
			return err
		}
		covered, counts, err := countDeletes(tx, all)
		if err != nil {
			return err
		}
		last := int64(0)
		for _, d := range all {
			if d.ID <= upTo {
				last = d.ID
				if !covered[d.ID] {
					n += counts[d.ID]
				}
			}
		}
		if last == 0 {
			return nil
		}
		if err := tx.SetMeta(store.MetaDeletesHeld, 0); err != nil {
			return err
		}
		if err := tx.SetMeta(store.MetaDeletesUpTo, 0); err != nil {
			return err
		}
		return tx.SetMeta(store.MetaDeletesConfirmed, last)
	})
	return n, err
}

// fail records a failure; the next try waits 1, 2, 4… minutes up to an hour (or wait).
func (r *Runner) fail(ctx context.Context, tr *store.Transfer, err error, wait time.Duration) {
	tr.Attempts++
	if err != nil {
		tr.LastError = err.Error()
	}
	if wait == 0 {
		wait = min(time.Minute<<min(tr.Attempts-1, 6), time.Hour)
	}
	tr.NextTry = r.clock().Add(wait).UnixNano()
	_ = r.S.Update(ctx, func(tx *store.Tx) error { return tx.UpdateTransfer(tr) })
}

func (r *Runner) one(ctx context.Context, tr *store.Transfer, st *Stats) (outcome, error) {
	var it *store.Item
	if err := r.S.View(ctx, func(tx *store.Tx) (err error) { it, err = tx.Get(tr.DriveID, tr.ItemID); return }); err != nil {
		return failed, err
	}
	if it == nil { // gone meanwhile: nothing to send
		return done, r.S.Update(ctx, func(tx *store.Tx) error { return tx.Dequeue(tr.DriveID, tr.ItemID, tr.Kind) })
	}
	switch tr.Kind {
	case store.KindMkdir:
		return r.mkdir(ctx, it, st)
	case store.KindUpload:
		return r.upload(ctx, tr, it, st)
	case store.KindMove:
		return r.move(ctx, it, st)
	case store.KindDelete:
		return r.remove(ctx, it, st)
	case store.KindDownload:
		if !it.Dir && !content.Local(it) {
			err := r.hydrate(ctx, it)
			r.progress(it, store.KindDownload, it.Size, it.Size) // (ended, either way)
			if err != nil {
				return failed, err
			}
			st.Downloaded++
		}
	}
	return done, r.S.Update(ctx, func(tx *store.Tx) error { return tx.Dequeue(tr.DriveID, tr.ItemID, tr.Kind) })
}

// call sends a JSON request (body may be nil) and decodes the answer into out (may be nil).
func (r *Runner) call(ctx context.Context, method, u string, body, out any, noAuth bool, hdr http.Header) (*http.Response, error) {
	req := &graph.Request{Method: method, URL: u, Header: http.Header{"Accept": {"application/json"}}, NoAuth: noAuth}
	for k, v := range hdr {
		req.Header[k] = v
	}
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		req.Header.Set("Content-Type", "application/json")
		req.Body = func() (io.Reader, error) { return bytes.NewReader(b), nil }
	}
	resp, err := r.G.Do(ctx, req)
	if err != nil {
		if graph.StatusOf(err) == http.StatusInsufficientStorage {
			return nil, errors.Join(ErrQuota, err)
		}
		return nil, err
	}
	defer resp.Body.Close()
	if out != nil {
		if err := json.NewDecoder(resp.Body).Decode(out); err != nil && !errors.Is(err, io.EOF) {
			return resp, fmt.Errorf("queue: decode %s %s: %w", method, u, err)
		}
	}
	return resp, nil
}

func itemURL(drive, id string) string {
	return "/drives/" + url.PathEscape(drive) + "/items/" + url.PathEscape(id)
}

// childURL addresses name under parent by path ("…/items/{parent}:/{name}:").
func childURL(drive, parent, name string) string {
	return itemURL(drive, parent) + ":/" + url.PathEscape(name) + ":"
}

// parentReady returns the item's parent when it exists in the cloud (nil: wait for its mkdir).
func (r *Runner) parentReady(ctx context.Context, it *store.Item) (*store.Item, error) {
	var p *store.Item
	err := r.S.View(ctx, func(tx *store.Tx) (err error) { p, err = tx.Get(it.ParentDrive, it.ParentID); return })
	if err != nil || p == nil || p.IsLocal() || p.Orphan { // not in the cloud (yet / any more)
		return nil, err
	}
	return p, nil
}

// hydrate downloads a pinned file, telling its progress as bytes come in — at most twice a second, and
// below the total until it is done (a broken run counted twice must not show the file finished): 6.159.13
func (r *Runner) hydrate(ctx context.Context, it *store.Item) error {
	have, _, _ := r.C.Cached(ctx, it)
	r.progress(it, store.KindDownload, min(have, it.Size-1), it.Size)
	var mu sync.Mutex
	last := time.Now()
	return r.C.HydrateProgress(ctx, it, func(n int64) {
		mu.Lock()
		have += n
		now, d := time.Now(), min(have, it.Size-1)
		emit := now.Sub(last) >= progressEvery
		if emit {
			last = now
		}
		mu.Unlock()
		if emit {
			r.progress(it, store.KindDownload, d, it.Size)
		}
	})
}

// progressEvery: how often a download tells its progress (a var: tests)
var progressEvery = 500 * time.Millisecond

func (r *Runner) progress(it *store.Item, kind string, done, total int64) {
	if r.OnProgress != nil {
		r.OnProgress(it, kind, done, total)
	}
}

func (r *Runner) changed(c ...delta.Change) {
	if r.OnChange != nil && len(c) > 0 {
		r.OnChange(c)
	}
}

// rekey gives an item made here the ID the cloud gave it (in tx), moving its cache file along.
func (r *Runner) rekey(tx *store.Tx, it *store.Item, newID string) error {
	if newID == it.ID {
		return nil
	}
	from, to := r.C.Path(it.DriveID, it.ID), r.C.Path(it.DriveID, newID)
	if err := tx.Rekey(it.DriveID, it.ID, newID); err != nil {
		return err
	}
	if _, err := os.Stat(from); err == nil {
		if err := os.Rename(from, to); err != nil {
			return err
		}
		tx.OnRollback(func() { _ = os.Rename(to, from) }) // (not committed: back where the database points — F-14)
	}
	it.ID = newID
	return nil
}

func (r *Runner) mkdir(ctx context.Context, it *store.Item, st *Stats) (outcome, error) {
	p, err := r.parentReady(ctx, it)
	if err != nil || p == nil {
		return later, err
	}
	var got graph.DriveItem
	_, err = r.call(ctx, http.MethodPost, itemURL(p.DriveID, p.ID)+"/children",
		map[string]any{"name": it.Name, "folder": map[string]any{}, "@microsoft.graph.conflictBehavior": "fail"}, &got, false, nil)
	made := true                                    // (false: a folder that was there already — kept whatever happens here)
	if graph.StatusOf(err) == http.StatusConflict { // a folder of that name came meanwhile: the two become one
		made, got = false, graph.DriveItem{}
		if _, err = r.call(ctx, http.MethodGet, childURL(p.DriveID, p.ID, it.Name), nil, &got, false, nil); err == nil && got.Folder == nil {
			return failed, fmt.Errorf("queue: a file named %q is in the way of the folder", it.Name)
		}
	}
	if err != nil {
		return failed, err
	}
	gone := false
	err = r.S.Update(ctx, func(tx *store.Tx) error {
		cur, err := tx.Get(it.DriveID, it.ID)
		if err != nil || cur == nil {
			gone = cur == nil
			return err
		}
		if err := tx.Dequeue(cur.DriveID, cur.ID, store.KindMkdir); err != nil {
			return err
		}
		if err := r.rekey(tx, cur, graph.NormalizeItemID(got.ID)); err != nil {
			return err
		}
		if err := r.movedMeanwhile(tx, it, cur); err != nil {
			return err
		}
		cur.ETag, cur.CTag, cur.Orphan = got.ETag, got.CTag, false
		return tx.Put(cur)
	})
	if err == nil && gone && made { // removed here while it was made: it goes from the cloud too (F-12)
		if _, err := r.call(ctx, http.MethodDelete, itemURL(p.DriveID, graph.NormalizeItemID(got.ID)), nil, nil, false, nil); err != nil &&
			graph.StatusOf(err) != http.StatusNotFound {
			return failed, err
		}
		return done, nil
	}
	if err == nil {
		st.Created++
	}
	return done, err
}

// movedMeanwhile: an item made here renamed or moved while it was being made in the cloud (a browser's
// x.part → x) — what was sent had the old name: a move follows, and the next sync keeps the new one
// (audit 6.159.10 F-03).
func (r *Runner) movedMeanwhile(tx *store.Tx, sent, cur *store.Item) error {
	if cur.Name == sent.Name && cur.ParentDrive == sent.ParentDrive && cur.ParentID == sent.ParentID {
		return nil
	}
	cur.LocalMeta = true
	return tx.Enqueue(cur.DriveID, cur.ID, store.KindMove)
}

func (r *Runner) move(ctx context.Context, it *store.Item, st *Stats) (outcome, error) {
	dequeue := func() error {
		return r.S.Update(ctx, func(tx *store.Tx) error { return tx.Dequeue(it.DriveID, it.ID, store.KindMove) })
	}
	if it.IsLocal() || it.LocalDeleted {
		return done, dequeue() // its upload / deletion carries it
	}
	p, err := r.parentReady(ctx, it)
	if err != nil || p == nil {
		return later, err
	}
	var got graph.DriveItem
	_, err = r.call(ctx, http.MethodPatch, itemURL(it.DriveID, it.ID),
		map[string]any{"name": it.Name, "parentReference": map[string]any{"id": p.ID}}, &got, false, nil)
	if graph.StatusOf(err) == http.StatusNotFound { // deleted in the cloud: the sync settles it
		return done, dequeue()
	}
	if err != nil {
		return failed, err
	}
	err = r.S.Update(ctx, func(tx *store.Tx) error {
		cur, err := tx.Get(it.DriveID, it.ID)
		if err != nil || cur == nil {
			return err
		}
		if err := tx.Dequeue(cur.DriveID, cur.ID, store.KindMove); err != nil {
			return err
		}
		if cur.Name == it.Name && cur.ParentID == it.ParentID { // not moved again meanwhile
			cur.LocalMeta = false
		} else if err := tx.Enqueue(cur.DriveID, cur.ID, store.KindMove); err != nil {
			return err
		}
		cur.ETag = got.ETag
		return tx.Put(cur)
	})
	if err == nil {
		st.Moved++
	}
	return done, err
}

func (r *Runner) remove(ctx context.Context, it *store.Item, st *Stats) (outcome, error) {
	// (one inside a folder whose deletion is queued too is never started: the round's guard leaves it to
	// that folder's DELETE, which takes it along — no call of its own, and no scan of the queue per item,
	// quadratic for rm -r of a big folder: audit 6.159.10 F-10)
	_, err := r.call(ctx, http.MethodDelete, itemURL(it.DriveID, it.ID), nil, nil, false, nil)
	if err != nil && graph.StatusOf(err) != http.StatusNotFound {
		return failed, err // 423 locked, 403 read-only…: tried again later
	}
	err = r.S.Update(ctx, func(tx *store.Tx) error {
		var drop func(drive, id string) error
		drop = func(drive, id string) error {
			kids, err := tx.Children(drive, id)
			if err != nil {
				return err
			}
			for _, k := range kids {
				if k.Dirty || k.IsLocal() { // changed / made here meanwhile: kept, re-made by its upload
					k.Orphan = true
					if err := tx.Put(k); err != nil {
						return err
					}
					continue
				}
				if err := drop(k.DriveID, k.ID); err != nil {
					return err
				}
			}
			_ = os.Remove(r.C.Path(drive, id))
			if err := tx.DeleteCache(drive, id); err != nil {
				return err
			}
			return tx.Delete(drive, id)
		}
		// in OneDrive's recycle bin now: listed, to bring back (6.159.11.6)
		if it.Scope == "me" {
			if err := tx.AddBin(it, tx.Path(it), r.clock()); err != nil {
				return err
			}
		}
		return drop(it.DriveID, it.ID)
	})
	if err == nil {
		st.Deleted++
	}
	return done, err
}

// snapshot is the local file an upload sends.
type snapshot struct {
	size  int64
	mtime time.Time
	hash  string
}

func (r *Runner) snap(it *store.Item) (snapshot, error) {
	f, err := os.Open(r.C.Path(it.DriveID, it.ID))
	if err != nil {
		return snapshot{}, err
	}
	defer f.Close()
	h := quickxor.New()
	n, err := io.Copy(h, f)
	if err != nil {
		return snapshot{}, err
	}
	return snapshot{size: n, mtime: it.MTime, hash: h.Base64()}, nil
}

func (r *Runner) upload(ctx context.Context, tr *store.Transfer, it *store.Item, st *Stats) (outcome, error) {
	if it.LocalDeleted || it.Dir {
		return done, r.S.Update(ctx, func(tx *store.Tx) error { return tx.Dequeue(it.DriveID, it.ID, store.KindUpload) })
	}
	if r.Writing != nil && r.Writing(it.Inode) {
		return later, nil
	}
	p, err := r.parentReady(ctx, it)
	if err != nil || p == nil {
		return later, err
	}
	asNew := it.IsLocal() || it.Orphan
	if !asNew { // the cloud must still have the version the change was made from (trap 6: not If-Match)
		var cloud graph.DriveItem
		_, err := r.call(ctx, http.MethodGet, itemURL(it.DriveID, it.ID), nil, &cloud, false, nil)
		switch {
		case graph.StatusOf(err) == http.StatusNotFound:
			asNew = true // deleted in the cloud meanwhile: the change becomes a new file
		case err != nil:
			return failed, err
		case it.CTag != "" && cloud.CTag != it.CTag:
			// the cloud has this machine's own bytes: an upload that got there before the daemon could
			// write it down (it died) — sent, not a change made there (audit 6.159.10 F-16)
			if h := cloud.QuickXorHash(); h != "" {
				if sn, err := r.snap(it); err == nil && sn.hash == h {
					return done, r.uploaded(ctx, it, sn, &cloud, st)
				}
			}
			return done, r.conflict(ctx, it, &cloud, st)
		}
	}
	sn, err := r.snap(it)
	if err != nil {
		return failed, err
	}
	r.progress(it, store.KindUpload, 0, sn.size)
	defer r.progress(it, store.KindUpload, sn.size, sn.size)
	var got graph.DriveItem
	// an empty file: a simple PUT (a session takes no empty file), then its time. Any other goes through an
	// upload session, which takes the file's time when made — a simple PUT then a PATCH of the time made
	// two versions on OneDrive for each save
	if sn.size == 0 {
		u := itemURL(it.DriveID, it.ID) + "/content"
		if asNew {
			u = childURL(p.DriveID, p.ID, it.Name) + "/content?@microsoft.graph.conflictBehavior=fail"
		}
		data, err := os.ReadFile(r.C.Path(it.DriveID, it.ID))
		if err != nil {
			return failed, err
		}
		if int64(len(data)) != sn.size {
			return later, nil // changed while being read
		}
		resp, err := r.G.Do(ctx, &graph.Request{Method: http.MethodPut, URL: u,
			Header: http.Header{"Content-Type": {"application/octet-stream"}},
			Body:   func() (io.Reader, error) { return r.G.Upload.Reader(ctx, bytes.NewReader(data)), nil }})
		if graph.StatusOf(err) == http.StatusConflict {
			return done, r.renameForConflict(ctx, it, st) // a cloud file of this name appeared
		}
		if graph.StatusOf(err) == http.StatusInsufficientStorage {
			return failed, errors.Join(ErrQuota, err)
		}
		if err != nil {
			return failed, err
		}
		err = json.NewDecoder(resp.Body).Decode(&got)
		resp.Body.Close()
		if err != nil {
			return failed, err
		}
		// a simple PUT takes the server's time: give it the file's (trap 12)
		var fixed graph.DriveItem
		if _, err := r.call(ctx, http.MethodPatch, itemURL(it.DriveID, graph.NormalizeItemID(got.ID)),
			map[string]any{"fileSystemInfo": map[string]any{"lastModifiedDateTime": sn.mtime.UTC().Format(time.RFC3339Nano)}},
			&fixed, false, nil); err == nil && fixed.ID != "" {
			got = fixed
		}
	} else {
		var o outcome
		o, err = r.session(ctx, tr, it, p, asNew, sn, &got)
		if o != done || err != nil {
			if graph.StatusOf(err) == http.StatusConflict {
				return done, r.renameForConflict(ctx, it, st)
			}
			if graph.StatusOf(err) == http.StatusInsufficientStorage {
				return failed, errors.Join(ErrQuota, err)
			}
			return o, err
		}
	}
	if h := got.QuickXorHash(); h != "" && h != sn.hash {
		return failed, fmt.Errorf("queue: %s arrived different (QuickXorHash %s, sent %s)", it.Name, h, sn.hash)
	}
	return done, r.uploaded(ctx, it, sn, &got, st)
}

// session uploads through an upload session, resuming the one saved in tr when the file is unchanged.
func (r *Runner) session(ctx context.Context, tr *store.Transfer, it, p *store.Item, asNew bool, sn snapshot, got *graph.DriveItem) (outcome, error) {
	save := func() error { return r.S.Update(ctx, func(tx *store.Tx) error { return tx.UpdateTransfer(tr) }) }
	for attempt := 0; attempt < 3; attempt++ {
		if tr.UploadURL != "" && (tr.SrcSize != sn.size || tr.SrcMTime != sn.mtime.UnixNano()) {
			_, _ = r.call(ctx, http.MethodDelete, tr.UploadURL, nil, nil, true, nil) // the file changed: start over
			tr.UploadURL = ""
		}
		if tr.UploadURL != "" { // resume: ask where the session is
			var status struct {
				NextExpectedRanges []string `json:"nextExpectedRanges"`
			}
			_, err := r.call(ctx, http.MethodGet, tr.UploadURL, nil, &status, true, nil)
			switch {
			case graph.StatusOf(err) == http.StatusNotFound || graph.StatusOf(err) == http.StatusForbidden:
				tr.UploadURL = "" // expired (trap 5): a new one
			case err != nil:
				return failed, err
			case len(status.NextExpectedRanges) > 0:
				start, _, _ := strings.Cut(status.NextExpectedRanges[0], "-")
				tr.Offset, _ = strconv.ParseInt(start, 10, 64)
			}
		}
		if tr.UploadURL == "" {
			u := itemURL(it.DriveID, it.ID) + "/createUploadSession"
			conflict := "replace"
			if asNew {
				u, conflict = childURL(p.DriveID, p.ID, it.Name)+"/createUploadSession", "fail"
			}
			var s struct {
				UploadURL string `json:"uploadUrl"`
			}
			_, err := r.call(ctx, http.MethodPost, u, map[string]any{"item": map[string]any{
				"@microsoft.graph.conflictBehavior": conflict,
				"fileSystemInfo":                    map[string]any{"lastModifiedDateTime": sn.mtime.UTC().Format(time.RFC3339Nano)},
			}}, &s, false, nil)
			if err != nil {
				return failed, err
			}
			tr.UploadURL, tr.Offset, tr.SrcSize, tr.SrcMTime = s.UploadURL, 0, sn.size, sn.mtime.UnixNano()
			if err := save(); err != nil {
				return failed, err
			}
		}
		o, err := r.chunks(ctx, tr, it, sn, got, save)
		if graph.StatusOf(err) == http.StatusNotFound || graph.StatusOf(err) == http.StatusForbidden {
			tr.UploadURL = "" // the session expired mid-way: a new one, from the start
			continue
		}
		return o, err
	}
	return failed, errors.New("queue: upload sessions keep expiring")
}

func (r *Runner) chunks(ctx context.Context, tr *store.Transfer, it *store.Item, sn snapshot, got *graph.DriveItem, save func() error) (outcome, error) {
	f, err := os.Open(r.C.Path(it.DriveID, it.ID))
	if err != nil {
		return failed, err
	}
	defer f.Close()
	buf := make([]byte, r.chunk())
	for tr.Offset < sn.size {
		if r.Writing != nil && r.Writing(it.Inode) {
			return later, nil // being written again: the session waits (it is resumed or restarted)
		}
		if fi, err := f.Stat(); err != nil || fi.Size() != sn.size {
			// (its parts would stay in the cloud until it expires — audit 6.159.10 F-26)
			_, _ = r.call(ctx, http.MethodDelete, tr.UploadURL, nil, nil, true, nil)
			tr.UploadURL = ""
			_ = save()
			return later, nil
		}
		n, err := f.ReadAt(buf[:min(int64(len(buf)), sn.size-tr.Offset)], tr.Offset)
		if err != nil && !errors.Is(err, io.EOF) {
			return failed, err
		}
		data := buf[:n]
		start := tr.Offset
		resp, err := r.G.Do(ctx, &graph.Request{Method: http.MethodPut, URL: tr.UploadURL, NoAuth: true,
			Header: http.Header{"Content-Range": {fmt.Sprintf("bytes %d-%d/%d", start, start+int64(n)-1, sn.size)}},
			Body:   func() (io.Reader, error) { return r.G.Upload.Reader(ctx, bytes.NewReader(data)), nil }})
		if graph.StatusOf(err) == http.StatusRequestedRangeNotSatisfiable {
			tr.Offset = -1 // ask the session where it is
			return r.resync(ctx, tr, save)
		}
		if err != nil {
			return failed, err
		}
		if resp.StatusCode == http.StatusAccepted {
			resp.Body.Close()
			tr.Offset = start + int64(n)
			r.progress(it, store.KindUpload, tr.Offset, sn.size)
			if err := save(); err != nil {
				return failed, err
			}
			continue
		}
		err = json.NewDecoder(resp.Body).Decode(got)
		resp.Body.Close()
		if err != nil {
			return failed, err
		}
		tr.UploadURL, tr.Offset = "", 0
		return done, save()
	}
	return failed, errors.New("queue: the session wants no more bytes but gave no item")
}

func (r *Runner) resync(ctx context.Context, tr *store.Transfer, save func() error) (outcome, error) {
	var status struct {
		NextExpectedRanges []string `json:"nextExpectedRanges"`
	}
	if _, err := r.call(ctx, http.MethodGet, tr.UploadURL, nil, &status, true, nil); err != nil {
		return failed, err
	}
	if len(status.NextExpectedRanges) == 0 {
		return failed, errors.New("queue: the session reports no range")
	}
	start, _, _ := strings.Cut(status.NextExpectedRanges[0], "-")
	tr.Offset, _ = strconv.ParseInt(start, 10, 64)
	return failed, save() // tried again soon, from there
}

// uploaded records a successful upload: the item becomes the cloud's version unless it changed meanwhile.
func (r *Runner) uploaded(ctx context.Context, it *store.Item, sn snapshot, got *graph.DriveItem, st *Stats) error {
	var ch []delta.Change
	err := r.S.Update(ctx, func(tx *store.Tx) error {
		cur, err := tx.Get(it.DriveID, it.ID)
		if err != nil {
			return err
		}
		newID := graph.NormalizeItemID(got.ID)
		if cur == nil || cur.LocalDeleted { // deleted here while uploading: the copy just made goes too
			if cur == nil {
				go func() {
					_, _ = r.call(context.Background(), http.MethodDelete, itemURL(it.DriveID, newID), nil, nil, false, nil)
				}()
				return nil
			}
			return r.rekey(tx, cur, newID)
		}
		if err := r.rekey(tx, cur, newID); err != nil {
			return err
		}
		if err := r.movedMeanwhile(tx, it, cur); err != nil {
			return err
		}
		cur.ETag, cur.CTag, cur.QuickXor = got.ETag, got.CTag, got.QuickXorHash()
		cur.Orphan, cur.Conflict = false, false
		if cur.Size == sn.size && cur.MTime.Equal(sn.mtime) { // unchanged since read: clean now
			cur.Dirty = false
			if err := tx.Dequeue(cur.DriveID, cur.ID, store.KindUpload); err != nil {
				return err
			}
			cur.Content = store.Available
			if err := r.C.MarkClean(tx, cur); err != nil {
				return err
			}
		} // else: changed again while uploading — still dirty and queued, now based on this version
		ch = append(ch, delta.Change{Ino: cur.Inode})
		return tx.Put(cur)
	})
	if err == nil {
		st.Uploaded++
		r.changed(ch...)
	}
	return err
}

// ConflictName is where a change that lost to a cloud change is kept: "name (conflict host date).ext".
func ConflictName(name, host string, day time.Time) string {
	ext := path.Ext(name)
	stem := strings.TrimSuffix(name, ext)
	if stem == "" { // ".bashrc"
		stem, ext = name, ""
	}
	if host = strings.Map(func(r rune) rune {
		if strings.ContainsRune(`<>:"|?*/\`, r) || r < 0x20 {
			return '-'
		}
		return r
	}, host); host == "" {
		host = "linux"
	}
	return fmt.Sprintf("%s (conflict %s %s)%s", stem, host, day.Format("2006-01-02"), ext)
}

// freeName returns name, or name with " 2", " 3"… before the extension, unused in the folder.
func freeName(tx *store.Tx, drive, parent, name string) (string, error) {
	kids, err := tx.VisibleChildren(drive, parent)
	if err != nil {
		return "", err
	}
	taken := func(n string) bool {
		for _, k := range kids {
			if names.Same(k.Name, n) {
				return true
			}
		}
		return false
	}
	ext := path.Ext(name)
	stem := strings.TrimSuffix(name, ext)
	cand := name
	for i := 2; taken(cand); i++ {
		cand = fmt.Sprintf("%s %d%s", stem, i, ext)
	}
	return cand, nil
}

// conflict keeps both: the change made here moves to a new local item named for the conflict (uploaded as
// a new file), and the item takes the cloud's version (downloaded again when read).
func (r *Runner) conflict(ctx context.Context, it *store.Item, cloud *graph.DriveItem, st *Stats) error {
	var ch []delta.Change
	err := r.S.Update(ctx, func(tx *store.Tx) error {
		cur, err := tx.Get(it.DriveID, it.ID)
		if err != nil || cur == nil {
			return err
		}
		name, err := freeName(tx, cur.ParentDrive, cur.ParentID, ConflictName(cur.Name, r.Host, r.clock()))
		if err != nil {
			return err
		}
		cp := &store.Item{DriveID: cur.DriveID, ID: store.NewLocalID(), ParentDrive: cur.ParentDrive, ParentID: cur.ParentID,
			Name: name, Size: cur.Size, MTime: cur.MTime, Scope: cur.Scope, Pinned: cur.Pinned, Dirty: true, Content: store.Available}
		from, to := r.C.Path(cur.DriveID, cur.ID), r.C.Path(cp.DriveID, cp.ID)
		if err := os.Rename(from, to); err != nil {
			return err
		}
		tx.OnRollback(func() { _ = os.Rename(to, from) }) // (F-14)
		if err := tx.Put(cp); err != nil {
			return err
		}
		if err := r.C.MarkLocal(tx, cp); err != nil {
			return err
		}
		if err := tx.Enqueue(cp.DriveID, cp.ID, store.KindUpload); err != nil {
			return err
		}
		if err := tx.Dequeue(cur.DriveID, cur.ID, store.KindUpload); err != nil {
			return err
		}
		if err := tx.DeleteCache(cur.DriveID, cur.ID); err != nil {
			return err
		}
		cur.Dirty, cur.Conflict, cur.Content = false, false, store.Online
		cur.ETag, cur.CTag, cur.QuickXor, cur.Size, cur.MTime = cloud.ETag, cloud.CTag, cloud.QuickXorHash(), cloud.Size, cloud.ModTime()
		ch = append(ch, delta.Change{Ino: cur.Inode, Content: true},
			delta.Change{Ino: cp.Inode, ParentDrive: cp.ParentDrive, ParentID: cp.ParentID, Name: cp.Name})
		return tx.Put(cur)
	})
	if err == nil {
		st.Conflicts++
		r.changed(ch...)
	}
	return err
}

// renameForConflict: a new file's name was taken in the cloud by a file this machine has not seen yet; the
// file made here takes a conflict name and goes up under it.
func (r *Runner) renameForConflict(ctx context.Context, it *store.Item, st *Stats) error {
	var ch []delta.Change
	err := r.S.Update(ctx, func(tx *store.Tx) error {
		cur, err := tx.Get(it.DriveID, it.ID)
		if err != nil || cur == nil {
			return err
		}
		name, err := freeName(tx, cur.ParentDrive, cur.ParentID, ConflictName(cur.Name, r.Host, r.clock()))
		if err != nil {
			return err
		}
		ch = append(ch, delta.Change{Ino: cur.Inode, OldParentDrive: cur.ParentDrive, OldParentID: cur.ParentID, OldName: cur.Name,
			ParentDrive: cur.ParentDrive, ParentID: cur.ParentID, Name: name})
		cur.Name = name
		return tx.Put(cur)
	})
	if err == nil {
		st.Conflicts++
		r.changed(ch...)
	}
	return err
}
