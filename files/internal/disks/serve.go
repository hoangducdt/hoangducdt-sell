package disks

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"os"
	"sync"
	"time"

	"github.com/godbus/dbus/v5"
)

type Request struct {
	ID         int     `json:"id"`
	Op         string  `json:"op"`
	Path       string  `json:"path"`
	DrivePath  string  `json:"drivePath"`
	Scheme     string  `json:"scheme"`
	FsType     string  `json:"fsType"`
	Label      *string `json:"label"`
	Name       *string `json:"name"`
	PartType   *string `json:"partType"`
	Recursive  bool    `json:"recursive"`
	Boot       *bool   `json:"boot"`
	Offset     uint64  `json:"offset"`
	Size       uint64  `json:"size"`
	Erase      string  `json:"erase"`
	Luks       bool    `json:"luks"`
	Enable     bool    `json:"enable"`
	Passphrase string  `json:"passphrase"`
	NewPass    string  `json:"newPassphrase"`
	File       string  `json:"file"`
	Dir        string  `json:"dir"`
	Options    string  `json:"options"`
	ReadOnly   bool    `json:"readOnly"`
	WriteMode  bool    `json:"writeMode"`
	Kind       string  `json:"kind"`
	WriteCache *bool   `json:"writeCache"`
	Standby    *int32  `json:"standby"`
	Apm        *int32  `json:"apm"`
	Aam        *int32  `json:"aam"`
	Guard      Guard   `json:"guard"`
	Replace    bool    `json:"replace"`
	By         string  `json:"by"`
	Samples    int     `json:"samples"`
	SampleSize int     `json:"sampleSize"`
}

type reply = map[string]any

type server struct {
	cli  *Client
	enc  *json.Encoder
	mu   sync.Mutex
	last []byte
	busy sync.Mutex
	stop context.CancelFunc
	held sync.Mutex
	wait sync.WaitGroup
}

var quick = map[string]bool{"refresh": true, "canFormat": true, "smartDetail": true}

func (s *server) send(v reply) {
	s.mu.Lock()
	defer s.mu.Unlock()
	_ = s.enc.Encode(v)
}

func (s *server) show(always bool) error {
	snap, err := s.cli.Snapshot()
	if err != nil {
		return err
	}
	raw, err := json.Marshal(snap)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if !always && bytes.Equal(raw, s.last) {
		return nil
	}
	s.last = raw
	return s.enc.Encode(reply{"ev": "snapshot", "snapshot": json.RawMessage(raw)})
}

func (s *server) watch(ctx context.Context, signals <-chan *dbus.Signal) {
	var due <-chan time.Time
	for {
		select {
		case <-ctx.Done():
			return
		case _, ok := <-signals:
			if !ok {
				return
			}
			if due == nil {
				due = time.After(300 * time.Millisecond)
			}
		case <-due:
			due = nil
			_ = s.show(false)
		}
	}
}

func (s *server) cancel() {
	s.held.Lock()
	stop := s.stop
	s.held.Unlock()
	if stop != nil {
		stop()
	}
}

func (c *Client) cancelJobs(objPath string) {
	snap, err := c.Snapshot()
	if err != nil {
		return
	}
	for _, j := range snap.Jobs {
		for _, o := range j.Objects {
			b := snap.Blocks[o]
			if j.Cancelable && b != nil && (o == objPath || b.PartTable == objPath || b.CryptoBackingDevice == objPath) {
				_ = c.at(j.Path).Call("org.freedesktop.UDisks2.Job.Cancel", 0, emptyOpts()).Err
			}
		}
	}
}

func Serve(ctx context.Context, in io.Reader, out io.Writer) error {
	ctx, quit := context.WithCancel(ctx)
	defer quit()
	conn, err := dbus.ConnectSystemBus()
	if err != nil {
		return err
	}
	defer conn.Close()
	s := &server{cli: NewClient(conn, os.Getenv("SELL_DISKS_ONLY")), enc: json.NewEncoder(out)}
	defer s.wait.Wait()
	defer s.cancel()
	if err := conn.AddMatchSignal(dbus.WithMatchSender(udisksBus)); err != nil {
		return err
	}
	signals := make(chan *dbus.Signal, 256)
	conn.Signal(signals)
	go s.watch(ctx, signals)
	if err := s.show(true); err != nil {
		s.send(reply{"ev": "error", "op": "refresh", "code": errCode(err), "message": err.Error()})
	}
	sc := bufio.NewScanner(in)
	sc.Buffer(nil, 1<<20)
	for ctx.Err() == nil && sc.Scan() {
		var r Request
		if err := json.Unmarshal(sc.Bytes(), &r); err != nil {
			s.send(reply{"ev": "error", "code": "invalid", "message": "bad json"})
			continue
		}
		s.take(ctx, r)
	}
	return sc.Err()
}

func (s *server) take(ctx context.Context, r Request) {
	fail := func(err error) {
		s.send(reply{"ev": "error", "id": r.ID, "op": r.Op, "code": errCode(err), "message": err.Error()})
	}
	if r.Op == "cancel" {
		s.cancel()
		return
	}
	slow := !quick[r.Op]
	if slow && !s.busy.TryLock() {
		fail(ErrBusyTask)
		return
	}
	task, stop := context.WithCancel(ctx)
	if slow {
		s.held.Lock()
		s.stop = stop
		s.held.Unlock()
	}
	s.wait.Add(1)
	go func() {
		defer s.wait.Done()
		done := make(chan struct{})
		if slow {
			go func() {
				select {
				case <-task.Done():
					s.cli.cancelJobs(r.Path)
				case <-done:
				}
			}()
		}
		more, err := s.run(task, r)
		close(done)
		cancelled := task.Err() != nil
		if slow {
			s.held.Lock()
			s.stop = nil
			s.held.Unlock()
			s.busy.Unlock()
			_ = s.show(false)
		}
		stop()
		if err != nil && cancelled {
			s.send(reply{"ev": "error", "id": r.ID, "op": r.Op, "code": "cancelled", "message": ""})
			return
		}
		if err != nil {
			fail(err)
			return
		}
		if more == nil {
			more = reply{}
		}
		if more["ev"] == nil {
			more["ev"] = "ok"
		}
		more["id"], more["op"] = r.ID, r.Op
		s.send(more)
	}()
}

func text(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

func (s *server) run(ctx context.Context, r Request) (reply, error) {
	c := s.cli
	tell := func(done, total uint64) {
		s.send(reply{"ev": "progress", "id": r.ID, "op": r.Op, "done": done, "total": total})
	}
	at := func(key string, v any, err error) (reply, error) { return reply{key: v}, err }
	switch r.Op {
	case "refresh":
		return nil, s.show(true)
	case "canFormat":
		can, err := c.CanFormat(r.FsType)
		return reply{"ev": "canFormat", "cap": can}, err
	case "mount":
		p, err := c.Mount(r.Path)
		return at("mountPoint", p, err)
	case "unmount":
		return nil, c.Unmount(r.Path)
	case "powerOff":
		return nil, c.PowerOff(r.DrivePath, false)
	case "eject":
		return nil, c.PowerOff(r.DrivePath, true)
	case "loopAttach":
		p, err := c.LoopAttach(r.File, r.ReadOnly)
		return at("path", p, err)
	case "newImage":
		p, err := c.NewImage(r.File, r.Size)
		return at("path", p, err)
	case "loopDetach":
		return nil, c.LoopDetach(r.Path)
	case "formatDisk":
		return nil, c.FormatDisk(r.Path, r.Scheme, r.Erase, r.Guard)
	case "formatPartition":
		return nil, c.FormatPartition(r.Path, r.FsType, text(r.Label), r.Luks, r.Passphrase, r.Erase, r.Guard)
	case "createPartition":
		p, err := c.CreatePartition(r.Path, r.Offset, r.Size, text(r.PartType), text(r.Name), r.Kind, r.FsType, text(r.Label), r.Luks, r.Passphrase, r.Erase, r.Guard)
		return at("path", p, err)
	case "deletePartition":
		return nil, c.DeletePartition(r.Path, r.Guard)
	case "editPartition":
		return nil, c.EditPartition(r.Path, r.Name, r.PartType, r.Boot, r.Label, r.Guard)
	case "resizePartition":
		return nil, c.ResizePartition(r.Path, r.Size, r.Guard)
	case "checkFS":
		ok, err := c.CheckFS(r.Path)
		return at("clean", ok, err)
	case "repairFS":
		ok, err := c.RepairFS(r.Path, r.Guard)
		return at("clean", ok, err)
	case "takeOwnership":
		return nil, c.TakeOwnership(r.Path, r.Recursive, r.Guard)
	case "unlock":
		p, err := c.Unlock(r.Path, r.Passphrase)
		return at("path", p, err)
	case "lock":
		return nil, c.Lock(r.Path)
	case "changePassphrase":
		return nil, c.ChangePassphrase(r.Path, r.Passphrase, r.NewPass, r.Guard)
	case "swapStart":
		return nil, c.SwapStart(r.Path)
	case "swapStop":
		return nil, c.SwapStop(r.Path)
	case "setFstab":
		return nil, c.SetFstab(r.Path, r.Enable, r.By, r.Dir, r.Options)
	case "setCrypttab":
		return nil, c.SetCrypttab(r.Path, r.Enable, r.Passphrase)
	case "smartDetail":
		info, err := c.SmartDetail(r.DrivePath)
		return reply{"ev": "smart", "drivePath": r.DrivePath, "smart": info}, err
	case "smartTest":
		return nil, c.SmartTest(r.DrivePath, r.Kind)
	case "standby":
		return nil, c.Standby(r.DrivePath)
	case "driveConfig":
		return nil, c.DriveConfig(r.DrivePath, r.WriteCache, r.Standby, r.Apm, r.Aam)
	case "backupImage":
		bad, err := c.BackupImage(ctx, r.Path, r.File, r.Replace, tell)
		return at("badBytes", bad, err)
	case "restoreImage":
		return nil, c.RestoreImage(ctx, r.Path, r.File, r.Guard, tell)
	case "benchmark":
		res, err := c.Benchmark(ctx, r.Path, r.WriteMode, r.Samples, r.SampleSize, r.Guard, tell)
		return reply{"ev": "benchmark", "path": r.Path, "result": res}, err
	}
	return nil, errors.Join(ErrInvalid)
}
