#!/usr/bin/env bash
set -euo pipefail
usage() {
    echo "usage: dev/cloud-mount.sh <source dir> <mount dir> [onedrive|gdrive]" >&2
    echo "  a FUSE loopback seen as a Sell cloud drive (fuse.<account>, source sell-<account>); stop: fusermount3 -u <mount dir>" >&2
    exit 2
}
[ $# -ge 2 ] || usage
src=$(realpath -- "$1")
mnt=$(realpath -- "$2")
account=${3:-onedrive}
case "$account" in onedrive|gdrive) ;; *) usage ;; esac
repo=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
sed 's/^module .*/module cloudmount/' "$repo/onedrive/go.mod" > "$work/go.mod"
cp "$repo/onedrive/go.sum" "$work/go.sum"
cat > "$work/main.go" <<'EOF'
package main

import (
	"log"
	"os"

	"github.com/hanwen/go-fuse/v2/fs"
	"github.com/hanwen/go-fuse/v2/fuse"
)

func main() {
	root, err := fs.NewLoopbackRoot(os.Args[1])
	if err != nil {
		log.Fatal(err)
	}
	server, err := fs.Mount(os.Args[2], root, &fs.Options{MountOptions: fuse.MountOptions{Name: os.Args[3], FsName: "sell-" + os.Args[3]}})
	if err != nil {
		log.Fatal(err)
	}
	server.Wait()
}
EOF
(cd "$work" && GOFLAGS=-mod=mod GOPROXY=off go build -buildvcs=false -o "$work/cloudmount" .)
"$work/cloudmount" "$src" "$mnt" "$account"
