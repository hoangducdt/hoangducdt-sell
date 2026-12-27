import base64
import io
import json
import os
import re
import socket
import sys
import tarfile
import time
import uuid

folder, action, args = sys.argv[1], sys.argv[2], sys.argv[3:]


class Serial:
    def __init__(self):
        self.s = socket.socket(socket.AF_UNIX)
        self.s.connect(os.path.join(folder, "serial.sock"))
        self.buf = b""

    def until(self, pattern, timeout):
        end = time.monotonic() + timeout
        while True:
            m = re.search(pattern, self.buf, re.S)
            if m:
                self.buf = self.buf[m.end():]
                return m
            left = end - time.monotonic()
            if left <= 0:
                raise SystemExit("login-vm: no answer from the VM; last output:\n" + self.buf[-2000:].decode(errors="replace"))
            self.s.settimeout(min(left, 1))
            try:
                self.buf += self.s.recv(65536)
            except TimeoutError:
                pass

    def wake(self, timeout):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            self.s.sendall(b"\necho sell-vm''-awake\n")
            try:
                self.until(rb"sell-vm-awake", 2)
                return
            except SystemExit:
                pass
        raise SystemExit("login-vm: the VM did not come up; last output:\n" + self.buf[-2000:].decode(errors="replace"))

    def run(self, command, timeout=120):
        tag = uuid.uuid4().hex
        self.s.sendall(b"stty -echo -onlcr cols 500 2>/dev/null; PS1=; bash --norc --noprofile 2>/dev/null <<'" + tag.encode() + b"'\n")
        lines = base64.encodebytes(f"exec 2>&1\nexport TERM=dumb SYSTEMD_COLORS=0 SYSTEMD_PAGER=\n{command}\n".encode()).decode().split()
        for i in range(0, len(lines), 20):
            chunk = "".join(lines[i:i + 20])
            self.s.sendall(f"printf %s {chunk} >> /run/{tag}\n".encode())
        body = f"echo {tag[:16]}''{tag[16:]}; base64 -d /run/{tag} > /run/{tag}.sh; bash /run/{tag}.sh </dev/null; r=$?; echo; echo {tag[16:]}''{tag[:16]}:$r; rm -f /run/{tag} /run/{tag}.sh\n{tag}\n"
        self.s.sendall(body.encode())
        self.until(tag[:16].encode() + tag[16:].encode() + rb"\r?\n", 60)
        m = self.until(rb"(.*?)\r?\n" + tag[16:].encode() + tag[:16].encode() + rb":(\d+)", timeout)
        return m.group(1).decode(errors="replace"), int(m.group(2))


class Qmp:
    def __init__(self):
        s = socket.socket(socket.AF_UNIX)
        s.connect(os.path.join(folder, "qmp.sock"))
        self.f = s.makefile("rwb")
        self.f.readline()
        self.call("qmp_capabilities")

    def call(self, name, **arguments):
        self.f.write(json.dumps({"execute": name, "arguments": arguments}).encode() + b"\n")
        self.f.flush()
        while True:
            r = json.loads(self.f.readline())
            if "error" in r:
                raise SystemExit("login-vm: " + r["error"]["desc"])
            if "return" in r:
                return r["return"]

    def press(self, combo):
        self.call("send-key", keys=[{"type": "qcode", "data": k} for k in combo.split("-")])
        time.sleep(0.08)


NAMES = {" ": "spc", "-": "minus", ".": "dot", "/": "slash", "\n": "ret"}

if action == "wait":
    c = Serial()
    c.wake(90)
    c.run("systemctl is-system-running --wait >/dev/null; true", 90)
elif action == "reboot":
    boot = "cat /proc/sys/kernel/random/boot_id"
    c = Serial()
    before = c.run(boot)[0]
    c.run("(sleep 1; systemctl reboot) >/dev/null 2>&1 &")
    time.sleep(3)
    for _ in range(30):
        c = Serial()
        try:
            c.wake(20)
            if c.run(boot, 5)[0] != before:
                break
        except SystemExit:
            pass
        c.s.close()
        time.sleep(1)
    else:
        raise SystemExit("login-vm: the VM did not restart")
    c.run("systemctl is-system-running --wait >/dev/null; true", 90)
elif action == "sh":
    out, code = Serial().run(" ".join(args))
    print(out)
    raise SystemExit(code)
elif action == "put":
    src, dst = args
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w:gz") as t:
        t.add(src, arcname=os.path.basename(dst))
    text = base64.b64encode(raw.getvalue()).decode()
    c = Serial()
    c.run("rm -f /run/put")
    for i in range(0, len(text), 60000):
        c.run(f"printf %s {text[i:i + 60000]} >> /run/put")
    out, code = c.run(f"mkdir -p {os.path.dirname(dst)} && base64 -d /run/put | tar -xz --no-same-owner -C {os.path.dirname(dst)}; rm -f /run/put")
    print(out, end="")
    raise SystemExit(code)
elif action == "key":
    q = Qmp()
    for k in args:
        q.press(k)
elif action == "type":
    q = Qmp()
    for ch in args[0]:
        q.press(NAMES.get(ch) or ("shift-" + ch.lower() if ch.isupper() else ch))
elif action == "shot":
    Qmp().call("screendump", filename=os.path.abspath(args[0]), format="png")
