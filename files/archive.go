package main

import (
	"bytes"
	"context"
	"strings"

	"sell-files/internal/archive"
	"sell-files/internal/ops"
	"sell-files/internal/paths"
)

func pack(r request, src []string, dir string) work {
	return func(ctx context.Context, _ *job, report func(ops.Progress)) ops.Result {
		level := 5
		if r.Level != nil {
			level = *r.Level
		}
		opts := archive.CreateOpts{
			Level:        level,
			EncryptNames: r.EncryptNames,
			SplitMB:      r.SplitMB,
		}
		return (&archive.Task{Report: report}).CreateWithOpts(ctx, src, dir, r.Name, r.Ext, r.Secret, opts)
	}
}

func unpack(r request, src []string, dir string) work {
	return func(ctx context.Context, _ *job, report func(ops.Progress)) ops.Result {
		var all ops.Result
		for _, p := range src {
			one := (&archive.Task{Report: report}).Extract(ctx, p, dir, r.Secret)
			all.Made = append(all.Made, one.Made...)
			all.Failed = append(all.Failed, one.Failed...)
			if all.Cancelled = one.Cancelled; all.Cancelled {
				break
			}
		}
		return all
	}
}

const showMost = 256 << 10

func (s *server) archiveManage(r request, file, dir string, src []string, bad func(string)) {
	if file == "" {
		bad("name")
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	s.mu.Lock()
	if s.jobs[r.ID] != nil {
		s.mu.Unlock()
		cancel()
		bad("id")
		return
	}
	s.jobs[r.ID] = &job{cancel: cancel, answer: make(chan ops.Choice, 1)}
	s.mu.Unlock()
	s.work.Go(func() {
		defer cancel()
		b := &archive.Book{Path: file, Password: r.Secret}
		said := reply{"ev": "archiveOk"}
		var err error
		switch r.Op {
		case "archiveList":
			var entries []archive.Entry
			entries, err = b.List(ctx)
			said = reply{"ev": "archiveList", "entries": append([]archive.Entry{}, entries...), "note": ""}
			if err == nil {
				said["note"] = b.Note(ctx)
			}
		case "archivePreview":
			var data []byte
			data, err = b.Preview(ctx, r.Entry, showMost)
			raw := bytes.IndexByte(data, 0) >= 0
			if raw {
				data = nil
			}
			said = reply{"ev": "archivePreview", "entry": r.Entry, "text": strings.ToValidUTF8(string(data), "\ufffd"), "binary": raw, "cut": len(data) == showMost}
		case "archiveOpen":
			var at []string
			at, err = b.Unwrap(ctx, r.Entries, dir)
			for i := range at {
				at[i] = paths.Encode(at[i])
			}
			said = reply{"ev": "archiveOpened", "paths": at}
		case "archiveExtractSelected":
			err = b.Extract(ctx, r.Entries, dir, r.Conflict)
		case "archiveTest":
			err = b.Test(ctx)
		case "archiveAdd":
			err = b.Add(ctx, src, r.Into, r.Conflict)
		case "archiveDelete":
			err = b.Delete(ctx, r.Entries)
		case "archiveRename":
			err = b.Rename(ctx, r.Entry, r.NewName)
		case "archiveNote":
			err = b.SetNote(ctx, r.Note)
		}
		s.mu.Lock()
		delete(s.jobs, r.ID)
		s.mu.Unlock()
		if err != nil {
			said = reply{"ev": "archiveError", "code": archive.ErrCode(err)}
		}
		said["id"], said["op"] = r.ID, r.Op
		s.send(said)
	})
}
