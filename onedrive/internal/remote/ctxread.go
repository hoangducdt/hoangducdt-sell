package remote

import (
	"context"
	"io"
)

// ContextReader reads r until ctx ends: a long read of a local file (the hash of a big one) stops with
// it — a stop of the service waited for one past systemd's stop timeout (audit 6.160.8.10 U1).
func ContextReader(ctx context.Context, r io.Reader) io.Reader { return ctxReader{ctx, r} }

type ctxReader struct {
	ctx context.Context
	r   io.Reader
}

func (c ctxReader) Read(p []byte) (int, error) {
	if err := c.ctx.Err(); err != nil {
		return 0, err
	}
	return c.r.Read(p)
}
