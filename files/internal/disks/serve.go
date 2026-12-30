package disks

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"io"
	"os"
	"sync"

	"github.com/godbus/dbus/v5"
)

type Request struct {
	ID         int     `json:"id"`
	Op         string  `json:"op"`
	Path       string  `json:"path"`
	DrivePath  string  `json:"drivePath"`
	Scheme     string  `json:"scheme"`
	FsType     string  `json:"fsType"`
	Label      string  `json:"label"`
	Name       *string `json:"name"`
	PartType   *string `json:"partType"`
	Flags      *uint64 `json:"flags"`
	Offset     uint64  `json:"offset"`
	Size       uint64  `json:"size"`
	EraseZero  bool    `json:"eraseZero"`
	Luks       bool    `json:"luks"`
	Passphrase string  `json:"passphrase"`
	NewPass    string  `json:"newPassphrase"`
	File       string  `json:"file"`
	ReadOnly   bool    `json:"readOnly"`
	WriteMode  bool    `json:"writeMode"`
	Kind       string  `json:"kind"`
	StandbyNow bool    `json:"standbyNow"`
	WriteCache *bool   `json:"writeCache"`
	Guard      Guard   `json:"guard"`
}

func errCode(err error) string {
	switch {
	case err == nil:
		return ""
	case errors.Is(err, ErrProtected):
		return "protected"
	case errors.Is(err, ErrNotAllowed):
		return "blocked"
	case errors.Is(err, ErrMismatch):
		return "mismatch"
	case errors.Is(err, ErrNotFound):
		return "notfound"
	case errors.Is(err, ErrInvalid):
		return "invalid"
	default:
		return "failed"
	}
}

func Serve(ctx context.Context, in io.Reader, out io.Writer) error {
	conn, err := dbus.ConnectSystemBus()
	if err != nil {
		return err
	}
	defer conn.Close()

	cli := NewClient(conn, os.Getenv("SELL_DISKS_ONLY"))
	enc := json.NewEncoder(out)
	var mu sync.Mutex
	send := func(v map[string]any) {
		mu.Lock()
		defer mu.Unlock()
		_ = enc.Encode(v)
	}

	if snap, err := cli.Snapshot(); err == nil {
		send(map[string]any{"ev": "snapshot", "snapshot": snap})
	} else {
		send(map[string]any{"ev": "error", "code": errCode(err), "message": err.Error()})
	}

	sc := bufio.NewScanner(in)
	sc.Buffer(nil, 1<<20)
	for sc.Scan() {
		if ctx.Err() != nil {
			break
		}
		var r Request
		if err := json.Unmarshal(sc.Bytes(), &r); err != nil {
			send(map[string]any{"ev": "error", "code": "invalid", "message": "bad json"})
			continue
		}
		handleRequest(ctx, cli, r, send)
	}
	return sc.Err()
}

func handleRequest(ctx context.Context, cli *Client, r Request, send func(map[string]any)) {
	fail := func(err error) {
		send(map[string]any{"ev": "error", "id": r.ID, "op": r.Op, "code": errCode(err), "message": err.Error()})
	}
	refresh := func() {
		if snap, err := cli.Snapshot(); err == nil {
			send(map[string]any{"ev": "snapshot", "snapshot": snap})
		}
	}
	switch r.Op {
	case "refresh":
		snap, err := cli.Snapshot()
		if err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "snapshot", "id": r.ID, "snapshot": snap})
	case "canFormat":
		capInfo, err := cli.CanFormat(r.FsType)
		if err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "canFormat", "id": r.ID, "cap": capInfo})
	case "mount":
		mp, err := cli.Mount(r.Path)
		if err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op, "mountPoint": mp})
		refresh()
	case "unmount":
		if err := cli.Unmount(r.Path); err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
		refresh()
	case "powerOff":
		if err := cli.PowerOff(r.DrivePath); err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
		refresh()
	case "loopAttach":
		p, err := cli.LoopAttach(r.File, r.ReadOnly)
		if err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op, "path": p})
		refresh()
	case "loopDetach":
		if err := cli.LoopDetach(r.Path); err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
		refresh()
	case "formatDisk":
		if err := cli.FormatDisk(r.Path, r.Scheme, r.EraseZero, r.Guard); err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
		refresh()
	case "formatPartition":
		if err := cli.FormatPartition(r.Path, r.FsType, r.Label, r.Luks, r.Passphrase, r.EraseZero, r.Guard); err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
		refresh()
	case "createPartition":
		pt := ""
		if r.PartType != nil {
			pt = *r.PartType
		}
		nm := ""
		if r.Name != nil {
			nm = *r.Name
		}
		p, err := cli.CreatePartition(r.Path, r.Offset, r.Size, pt, nm, r.FsType, r.Label, r.Luks, r.Passphrase, r.EraseZero, r.Guard)
		if err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op, "path": p})
		refresh()
	case "deletePartition":
		if err := cli.DeletePartition(r.Path, r.Guard); err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
		refresh()
	case "editPartition":
		var lbl *string
		if r.Label != "" {
			l := r.Label
			lbl = &l
		}
		if err := cli.EditPartition(r.Path, r.Name, r.PartType, r.Flags, lbl); err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
		refresh()
	case "resizePartition":
		if err := cli.ResizePartition(r.Path, r.Size, r.Guard); err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
		refresh()
	case "checkFS":
		ok, err := cli.CheckFS(r.Path)
		if err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op, "consistent": ok})
	case "repairFS":
		ok, err := cli.RepairFS(r.Path)
		if err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op, "repaired": ok})
		refresh()
	case "takeOwnership":
		if err := cli.TakeOwnership(r.Path); err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
	case "unlock":
		p, err := cli.Unlock(r.Path, r.Passphrase)
		if err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op, "path": p})
		refresh()
	case "lock":
		if err := cli.Lock(r.Path); err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
		refresh()
	case "changePassphrase":
		if err := cli.ChangePassphrase(r.Path, r.Passphrase, r.NewPass); err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
	case "swapStart":
		if err := cli.SwapStart(r.Path); err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
		refresh()
	case "swapStop":
		if err := cli.SwapStop(r.Path); err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
		refresh()
	case "setCrypttab":
		if err := cli.SetCrypttab(r.Path, r.Luks); err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
		refresh()
	case "smartDetail":
		info, err := cli.SmartDetail(r.DrivePath)
		if err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "smart", "id": r.ID, "drivePath": r.DrivePath, "smart": info})
	case "smartTest":
		if err := cli.SmartTest(r.DrivePath, r.Kind); err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
		refresh()
	case "driveConfig":
		if err := cli.DriveConfig(r.DrivePath, r.StandbyNow, r.WriteCache); err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
		refresh()
	case "backupImage":
		err := cli.BackupImage(ctx, r.Path, r.File, func(done int64, total uint64) {
			send(map[string]any{"ev": "progress", "id": r.ID, "op": r.Op, "done": done, "total": total})
		})
		if err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
	case "restoreImage":
		err := cli.RestoreImage(ctx, r.Path, r.File, r.Guard, func(done int64, total uint64) {
			send(map[string]any{"ev": "progress", "id": r.ID, "op": r.Op, "done": done, "total": total})
		})
		if err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "ok", "id": r.ID, "op": r.Op})
		refresh()
	case "benchmark":
		res, err := cli.Benchmark(ctx, r.Path, r.WriteMode, r.Guard)
		if err != nil {
			fail(err)
			return
		}
		send(map[string]any{"ev": "benchmark", "id": r.ID, "path": r.Path, "result": res})
	default:
		fail(ErrInvalid)
	}
}
