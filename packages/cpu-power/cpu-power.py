#!/usr/bin/python3 -IB
import ctypes
import os
import select
import socket
import struct
import time

PER_ACCOUNT = 8
LONGEST_GAP = 5.0
MOST_WATTS_PER_CPU = 2000


def clock():
    return time.clock_gettime(time.CLOCK_BOOTTIME)


class Counter:
    def __init__(self, fd, limit):
        self.fd = fd
        self.limit = limit

    def read(self):
        try:
            return int(os.pread(self.fd, 64, 0))
        except (OSError, ValueError):
            return None


def beside(fd, name):
    folder = os.path.dirname(os.readlink(f"/proc/self/fd/{fd}"))
    with open(os.path.join(folder, name), encoding="ascii") as f:
        return f.read().strip()


def counters(fds):
    found = []
    for fd in fds:
        try:
            if beside(fd, "name").startswith("package-"):
                found.append(Counter(fd, int(beside(fd, "max_energy_range_uj"))))
        except (OSError, ValueError):
            continue
    return found


def watts(before, after, limits):
    seconds = after[0] - before[0]
    if not 0 < seconds <= LONGEST_GAP or None in before[1] or None in after[1]:
        return None
    used = sum(b - a if b >= a else b + limit - a for a, b, limit in zip(before[1], after[1], limits, strict=True))
    power = round(used / 1e6 / seconds)
    return power if power <= MOST_WATTS_PER_CPU * len(limits) else None


def account(conn):
    return struct.unpack("3i", conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize("3i")))[1]


def people_at_the_machine():
    lib = ctypes.CDLL("libsystemd.so.0")
    libc = ctypes.CDLL(None)
    seats = ctypes.POINTER(ctypes.c_void_p)()
    people = set()
    for i in range(max(0, lib.sd_get_seats(ctypes.byref(seats)))):
        uid = ctypes.c_uint32()
        if lib.sd_seat_get_active(ctypes.c_void_p(seats[i]), None, ctypes.byref(uid)) >= 0:
            people.add(uid.value)
        libc.free(ctypes.c_void_p(seats[i]))
    libc.free(seats)
    return people


def admit(listener, clients, allowed):
    try:
        conn, _ = listener.accept()
    except OSError:
        return
    uid = account(conn)
    if uid not in allowed() or sum(c[1] == uid for c in clients) >= PER_ACCOUNT:
        conn.close()
        return
    conn.setblocking(False)
    clients.append((conn, uid))


def tell(clients, line, people):
    kept = []
    for conn, uid in clients:
        try:
            if uid not in people:
                raise OSError
            if line:
                conn.send(line)
            elif conn.recv(1024, socket.MSG_PEEK) == b"":
                raise OSError
        except BlockingIOError:
            pass
        except OSError:
            conn.close()
            continue
        kept.append((conn, uid))
    return kept


def turn_away(listener, idle):
    while select.select([listener], [], [], idle)[0]:
        try:
            listener.accept()[0].close()
        except OSError:
            continue


def serve(listener, zones, allowed, tick=1.0, idle=10.0):
    listener.setblocking(False)
    if not zones:
        turn_away(listener, idle)
        return
    limits = [z.limit for z in zones]
    clients, before = [], None
    quiet = clock()
    due = quiet + tick
    while True:
        if select.select([listener], [], [], max(0, due - clock()))[0]:
            admit(listener, clients, allowed)
        now = clock()
        if now < due:
            continue
        due = now + tick
        after = (now, [z.read() for z in zones]) if clients else None
        power = watts(before, after, limits) if before and after else None
        before = after
        if clients:
            clients = tell(clients, b"" if power is None else b"%d\n" % power, allowed())
            quiet = now
        elif now - quiet >= idle:
            return


def main():
    count = int(os.environ.get("LISTEN_FDS", "0")) if os.environ.get("LISTEN_PID") == str(os.getpid()) else 0
    names = os.environ.get("LISTEN_FDNAMES", "").split(":")
    given = {fd: name for fd, name in zip(range(3, 3 + count), names, strict=False)}
    listening = [fd for fd, name in given.items() if name == "listen"]
    if len(listening) != 1:
        raise SystemExit("started by systemd only")
    zones = counters(sorted(fd for fd, name in given.items() if name.startswith("zone")))
    serve(socket.socket(fileno=listening[0]), zones, people_at_the_machine)


if __name__ == "__main__":
    main()
