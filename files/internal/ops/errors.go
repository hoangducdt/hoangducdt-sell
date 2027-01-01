package ops

import (
	"context"
	"errors"
	"io/fs"
	"syscall"
)

var (
	errSame    = errors.New("same")
	errInside  = errors.New("inside")
	errSpecial = errors.New("special")
	errChanged = errors.New("changed")
	errType    = errors.New("type")
	errName    = errors.New("name")
	errKept    = errors.New("kept")
	errDiffers = errors.New("differs")
	errStopped = errors.New("stopped")
)

func Code(err error) string {
	for _, e := range []error{errSame, errInside, errSpecial, errChanged, errType, errName, errKept, errDiffers} {
		if errors.Is(err, e) {
			return e.Error()
		}
	}
	var no syscall.Errno
	if errors.As(err, &no) {
		switch no {
		case syscall.ENOSPC, syscall.EDQUOT:
			return "space"
		case syscall.EROFS:
			return "readonly"
		case syscall.ENAMETOOLONG, syscall.EILSEQ, syscall.EINVAL:
			return "name"
		case syscall.EFBIG:
			return "big"
		case syscall.ENODEV, syscall.ENXIO, syscall.EIO, syscall.ENOTCONN, syscall.ESTALE, syscall.ETIMEDOUT, syscall.EHOSTDOWN:
			return "device"
		case syscall.ENOTDIR:
			return "notdir"
		}
	}
	switch {
	case errors.Is(err, context.Canceled):
		return "cancelled"
	case errors.Is(err, fs.ErrExist):
		return "exists"
	case errors.Is(err, fs.ErrNotExist):
		return "missing"
	case errors.Is(err, fs.ErrPermission):
		return "denied"
	}
	return "other"
}

func stops(err error) bool {
	switch Code(err) {
	case "cancelled", "space", "readonly", "device":
		return true
	}
	return false
}
