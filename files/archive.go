package main

import (
	"context"
	"time"

	"sell-files/internal/archive"
	"sell-files/internal/ops"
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

func (s *server) archiveManage(r request, path, dir string, src []string, bad func(string)) {
	if path == "" {
		bad("name")
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
		defer cancel()
		switch r.Op {
		case "archiveList":
			entries, err := archive.List(ctx, path, r.Secret)
			if err != nil {
				s.send(reply{"ev": "archiveError", "id": r.ID, "op": r.Op, "code": archive.ErrCode(err)})
				return
			}
			s.send(reply{"ev": "archiveList", "id": r.ID, "entries": entries})
		case "archivePreview":
			data, err := archive.Preview(ctx, path, r.Entry, r.Secret, 256<<10)
			if err != nil {
				s.send(reply{"ev": "archiveError", "id": r.ID, "op": r.Op, "code": archive.ErrCode(err)})
				return
			}
			s.send(reply{"ev": "archivePreview", "id": r.ID, "entry": r.Entry, "text": string(data)})
		case "archiveExtractSelected":
			if dir == "" || len(r.Entries) == 0 {
				bad("name")
				return
			}
			if err := archive.ExtractSelectedWithMode(ctx, path, r.Entries, dir, r.Secret, r.Conflict); err != nil {
				s.send(reply{"ev": "archiveError", "id": r.ID, "op": r.Op, "code": archive.ErrCode(err)})
				return
			}
			s.send(reply{"ev": "archiveOk", "id": r.ID, "op": r.Op})
		case "archiveTest":
			if err := archive.Test(ctx, path, r.Secret); err != nil {
				s.send(reply{"ev": "archiveError", "id": r.ID, "op": r.Op, "code": archive.ErrCode(err)})
				return
			}
			s.send(reply{"ev": "archiveOk", "id": r.ID, "op": r.Op})
		case "archiveAdd":
			if len(src) == 0 {
				bad("name")
				return
			}
			if err := archive.Add(ctx, path, src, r.Secret); err != nil {
				s.send(reply{"ev": "archiveError", "id": r.ID, "op": r.Op, "code": archive.ErrCode(err)})
				return
			}
			s.send(reply{"ev": "archiveOk", "id": r.ID, "op": r.Op})
		case "archiveDelete":
			if len(r.Entries) == 0 {
				bad("name")
				return
			}
			if err := archive.Delete(ctx, path, r.Entries, r.Secret); err != nil {
				s.send(reply{"ev": "archiveError", "id": r.ID, "op": r.Op, "code": archive.ErrCode(err)})
				return
			}
			s.send(reply{"ev": "archiveOk", "id": r.ID, "op": r.Op})
		case "archiveRename":
			if r.Entry == "" || r.NewName == "" {
				bad("name")
				return
			}
			if err := archive.Rename(ctx, path, r.Entry, r.NewName, r.Secret); err != nil {
				s.send(reply{"ev": "archiveError", "id": r.ID, "op": r.Op, "code": archive.ErrCode(err)})
				return
			}
			s.send(reply{"ev": "archiveOk", "id": r.ID, "op": r.Op})
		}
	}()
}
