#!/usr/bin/env python3
# The Game HUD's end of the FPS layer's socket (docs/5.72-game-hud.md): listens on the path given
# (~/.local/state/hoangducdt/fps.sock), takes any number of games at once and prints each whole line
# they send on stdout for services/GameHud.qml. A game closing its end is normal (no message);
# only this user can connect (0600). Started by the shell with --pdeathsig: ends with it.
# One listener per socket: a second shell's (two left running) exits 3 instead of taking the first
# one's socket away (5.73 M7) — a lock next to the socket says who has it.
#   fps-listen.py SOCKET_PATH
import fcntl
import os
import selectors
import socket
import sys

MAX_LINE = 70000      # longer than any line the layer sends (lib/gamehud.js MAX_LINE): dropped


def main():
    path = sys.argv[1]
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    lock = os.open(path + ".lock", os.O_RDWR | os.O_CREAT | os.O_CLOEXEC, 0o600)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)   # held for the listener's life
    except BlockingIOError:
        print("fps-listen: socket in use by another shell", file=sys.stderr)
        sys.exit(3)
    try:
        os.unlink(path)          # left by a shell that crashed
    except FileNotFoundError:
        pass
    old = os.umask(0o077)
    srv = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    srv.bind(path)
    os.umask(old)
    srv.listen(16)
    srv.setblocking(False)
    sel = selectors.DefaultSelector()
    sel.register(srv, selectors.EVENT_READ)
    bufs = {}
    out = sys.stdout.buffer
    while True:
        for key, _ in sel.select():
            s = key.fileobj
            if s is srv:
                try:
                    c, _ = srv.accept()
                except (BlockingIOError, InterruptedError):
                    continue
                c.setblocking(False)
                sel.register(c, selectors.EVENT_READ)
                bufs[c] = b""
                continue
            try:
                data = s.recv(65536)
            except (BlockingIOError, InterruptedError):
                continue
            except OSError:
                data = b""
            if not data:
                sel.unregister(s)
                s.close()
                bufs.pop(s, None)
                continue
            *lines, rest = (bufs[s] + data).split(b"\n")
            bufs[s] = rest if len(rest) <= MAX_LINE else b""
            if lines:
                out.write(b"".join(line + b"\n" for line in lines if len(line) <= MAX_LINE))
                out.flush()


if __name__ == "__main__":
    try:
        main()
    except (BrokenPipeError, KeyboardInterrupt):
        pass
