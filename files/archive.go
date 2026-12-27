package main

import (
	"context"

	"sell-files/internal/archive"
	"sell-files/internal/ops"
)

func pack(r request, src []string, dir string) work {
	return func(ctx context.Context, _ *job, report func(ops.Progress)) ops.Result {
		return (&archive.Task{Report: report}).Create(ctx, src, dir, r.Name, r.Ext, r.Secret)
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
