#!/usr/bin/env bash
set -euo pipefail
usage() {
    cat <<'EOF'
A throwaway Arch VM for the login manager (6.172.3). No root on the host: Docker builds the disk, QEMU
runs as you. The VM has no network. Users: an / mk-an, binh / mk-binh; root on the serial console.
  login-vm.sh build           the image and the base disk (again after dev/login-vm/Dockerfile changes)
  login-vm.sh start [args]    boots a fresh copy of the base disk; args are added to the kernel command line
  login-vm.sh reboot          restarts the VM with the same disk and waits for it
  login-vm.sh sh <command>    runs a command as root in the VM, prints its output, exits with its code
  login-vm.sh put <src> <dst> copies a file or folder into the VM
  login-vm.sh key <keys…>     presses keys (QEMU names: a, ret, ctrl-alt-f2 …)
  login-vm.sh type <text>     types text
  login-vm.sh shot <png>      saves the screen
  login-vm.sh stop | wipe
SELL_LOGIN_VM_FILES: a folder that start puts on a second disk, /dev/vdb (put is slow above 1 MB).
SELL_LOGIN_VM_QEMU: more QEMU arguments, split on spaces (more disks, a tablet …).
SELL_LOGIN_VM: the folder for the disk and the sockets (default ~/.cache/hoangducdt-login-vm).
EOF
}
here="$(cd "$(dirname "$0")" && pwd)"
D="${SELL_LOGIN_VM:-${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt-login-vm}"
IMG=sell-login-vm
FW=${OVMF_CODE:-/usr/share/edk2/x64/OVMF_CODE.4m.fd}
FWVARS=${OVMF_VARS:-/usr/share/edk2/x64/OVMF_VARS.4m.fd}
ctl() { python3 -I "$here/login-vm/ctl.py" "$D" "$@"; }

case "${1:-}" in
build)
    mkdir -p "$D"
    docker build -t "$IMG" "$here/login-vm"
    c=$(docker create "$IMG"); trap 'docker rm -f "$c" >/dev/null' EXIT
    docker cp -L "$c:/boot/sell-kernel" "$D/kernel"
    docker cp -L "$c:/boot/sell.img" "$D/initrd"
    rm -f "$D/base.img"; truncate -s 8G "$D/base.img"
    docker export "$c" | mke2fs -q -F -t ext4 -d - "$D/base.img"
    debugfs -w -R "rm /.dockerenv" "$D/base.img" 2>/dev/null
    ;;
start)
    shift
    [ -f "$D/base.img" ] || { echo "login-vm: build first" >&2; exit 1; }
    "$0" stop
    cp --reflink=auto --sparse=always "$D/base.img" "$D/disk.img"
    cp "$FWVARS" "$D/vars.fd"
    rm -f "$D"/*.sock
    extra=()
    if [ -n "${SELL_LOGIN_VM_FILES:-}" ]; then
        rm -f "$D/files.img"; truncate -s 512M "$D/files.img"
        mke2fs -q -F -t ext4 -d "$SELL_LOGIN_VM_FILES" "$D/files.img"
        extra=(-drive "file=$D/files.img,format=raw,if=virtio,cache=unsafe")
    fi
    read -ra more <<< "${SELL_LOGIN_VM_QEMU:-}"
    qemu-system-x86_64 -enable-kvm -cpu host -smp 4 -m 3072 -nic none -display none -vga std \
        -drive if=pflash,format=raw,readonly=on,file="$FW" -drive if=pflash,format=raw,file="$D/vars.fd" \
        -drive file="$D/disk.img",format=raw,if=virtio,cache=unsafe "${extra[@]}" "${more[@]}" \
        -kernel "$D/kernel" -initrd "$D/initrd" -append "root=/dev/vda rw console=tty0 console=ttyS0 quiet loglevel=3 systemd.hostname=sell-vm $*" \
        -serial unix:"$D/serial.sock",server=on,wait=off -qmp unix:"$D/qmp.sock",server=on,wait=off \
        -pidfile "$D/pid" -daemonize
    ctl wait
    ;;
stop)
    if [ -f "$D/pid" ] && p=$(cat "$D/pid") && grep -qa qemu-system "/proc/$p/cmdline" 2>/dev/null; then
        kill "$p"; for _ in $(seq 50); do [ -d "/proc/$p" ] || break; sleep 0.1; done
    fi
    rm -f "$D/pid"
    ;;
wipe) "$0" stop; rm -rf -- "${D:?}"; docker image rm -f "$IMG" >/dev/null 2>&1 || true ;;
reboot|sh|put|key|type|shot) ctl "$@" ;;
*) usage; exit 2 ;;
esac
