package disks

import (
	"context"
	"io"
	"os"
	"time"

	"golang.org/x/sys/unix"
)

type BenchSample struct {
	Offset   int64   `json:"offset"`
	ReadMBs  float64 `json:"readMBs"`
	WriteMBs float64 `json:"writeMBs,omitempty"`
}

type BenchResult struct {
	Samples    []BenchSample `json:"samples"`
	AvgReadMBs float64       `json:"avgReadMBs"`
	AvgWriteMB float64       `json:"avgWriteMBs,omitempty"`
	AccessMs   float64       `json:"accessMs"`
}

func forget(f *os.File) { _ = unix.Fadvise(int(f.Fd()), 0, 0, unix.FADV_DONTNEED) }

func RunBenchmarkFD(ctx context.Context, f *os.File, size uint64, writeMode bool, samples int, sampleBytes int, tell Progress) (*BenchResult, error) {
	if size < 1<<20 {
		return nil, ErrInvalid
	}
	if samples <= 0 {
		samples = 40
	}
	if sampleBytes <= 0 {
		sampleBytes = 4 << 20
	}
	samples, sampleBytes = min(samples, 1000), min(max(sampleBytes, 4096), 100<<20)
	if uint64(sampleBytes) > size/2 {
		sampleBytes = int(size / 2)
	}
	sampleBytes = max(sampleBytes&^4095, 4096)
	samples = min(samples, int(min(size/uint64(sampleBytes), 1000)))
	buf := make([]byte, sampleBytes)
	res := &BenchResult{Samples: make([]BenchSample, 0, samples)}
	span := int64(size) - int64(sampleBytes)
	var sumR, sumW float64

	for i := 0; i < samples; i++ {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		var off int64
		if samples > 1 {
			off = (span * int64(i)) / int64(samples-1)
		}
		off &^= 4095
		forget(f)
		t0 := time.Now()
		n, err := f.ReadAt(buf, off)
		if err != nil && err != io.EOF {
			return nil, err
		}
		dt := time.Since(t0).Seconds()
		rMB := 0.0
		if dt > 0 && n > 0 {
			rMB = (float64(n) / (1024 * 1024)) / dt
		}
		sumR += rMB
		s := BenchSample{Offset: off, ReadMBs: rMB}
		if writeMode && n > 0 {
			tw0 := time.Now()
			wn, werr := f.WriteAt(buf[:n], off)
			if werr != nil {
				return nil, werr
			}
			_ = f.Sync()
			wdt := time.Since(tw0).Seconds()
			if wdt > 0 && wn > 0 {
				s.WriteMBs = (float64(wn) / (1024 * 1024)) / wdt
				sumW += s.WriteMBs
			}
		}
		res.Samples = append(res.Samples, s)
		if tell != nil {
			tell(uint64(i+1), uint64(samples))
		}
	}

	forget(f)
	probe := make([]byte, 4096)
	const probes = 60
	tAcc := time.Now()
	for i := 0; i < probes; i++ {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		off := (span * int64((i*7)%probes)) / probes
		off &^= 4095
		_, _ = f.ReadAt(probe, off)
	}
	res.AccessMs = time.Since(tAcc).Seconds() * 1000 / float64(probes)
	if len(res.Samples) > 0 {
		res.AvgReadMBs = sumR / float64(len(res.Samples))
		if writeMode {
			res.AvgWriteMB = sumW / float64(len(res.Samples))
		}
	}
	return res, nil
}
