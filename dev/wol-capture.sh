#!/usr/bin/env bash
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
if [ "${1:-}" != --inside ]; then exec timeout 30 unshare -rn "$0" --inside; fi
ip link add wol0 type veth peer name wol1
ip addr add 10.99.0.1/24 dev wol0
ip link set wol0 up
ip link set wol1 up
ip route add default dev wol0
sleep 1
python3 -I - "$repo/lib/wol.js" <<'EOF'
import json
import socket
import subprocess
import sys

MAC = "02:11:22:33:44:55"
WANT = b"\xff" * 6 + bytes.fromhex(MAC.replace(":", "")) * 16
ARGV = "const W=require(process.argv[1]);console.log(JSON.stringify(W.sendArgv({mac:process.argv[2],broadcast:process.argv[3],port:9})))"

sock = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(3))
sock.bind(("wol1", 0))
sock.settimeout(3)
failed = False
for target in ("255.255.255.255", "10.99.0.255"):
    subprocess.run(json.loads(subprocess.check_output(["node", "-e", ARGV, sys.argv[1], MAC, target])), check=True)
    while True:
        frame = sock.recv(2000)
        if frame[12:14] == b"\x08\x00" and frame[23] == 17 and frame[36:38] == b"\x00\x09":
            break
    size = int.from_bytes(frame[38:40], "big") - 8
    ok = frame[:6] == b"\xff" * 6 and frame[30:34] == socket.inet_aton(target) and size == 102 and frame[42:144] == WANT
    failed |= not ok
    print("ok  " if ok else "FAIL", target, "ethernet", frame[:6].hex(":"), size, "bytes")
sys.exit(failed)
EOF
