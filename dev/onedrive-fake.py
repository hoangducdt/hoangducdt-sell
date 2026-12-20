#!/usr/bin/env python3
"""A stand-in for the OneDrive daemon's control socket, to see the shell's OneDrive UI (Settings, tray) in the
nested niri with no drive, account or network: it answers the shell's commands with a fixed state.

    eval "$(scripts/dev-nested.sh --env)"   # (its XDG_RUNTIME_DIR: the nested shell's socket path)
    python3 dev/onedrive-fake.py [gdrive] [held] [account] [login] [paused] [refuse-pin]
        # gdrive: the Google Drive daemon (run one of each for both); held: a mass deletion waiting for a confirmation; account: another account was signed in;
        # login: not signed in yet; paused: paused for two hours; refuse-pin: "Always keep" refused
    # (Nautilus in the nested niri asks it too: Version history answers after 4 s)
    qs ipc -p "$SELL_REPO/shell.qml" call shell settingsPage system ; grim …

Socket: $XDG_RUNTIME_DIR/hoangducdt/onedrive.sock (gdrive.sock) — JSON lines, as onedrive/internal/ipc/ipc.go.
Stop it with Ctrl+C (the socket is removed).
"""
import json
import os
import socket
import sys
import threading
import time

HOME = os.path.expanduser("~")
GDRIVE = "gdrive" in sys.argv[1:]
MOUNT = os.path.join(HOME, "GoogleDrive" if GDRIVE else "OneDrive")
HELD = "held" in sys.argv[1:]
ACCOUNT = "account" in sys.argv[1:]
LOGIN = "login" in sys.argv[1:]
REFUSE_PIN = "refuse-pin" in sys.argv[1:]  # (pin answered "not ok": Nautilus says what was not done)
PAUSED = "paused" in sys.argv[1:]


def status():
    return {
        "state": "need-login" if LOGIN else "paused" if PAUSED else "ok", "mount": MOUNT, "owner": "" if LOGIN else "Example User",
        "paused": PAUSED, **({"pausedUntil": int(time.time()) + 7200, "pausedBy": "user"} if PAUSED else {}),
        "quota": {"total": 1 << 40, "used": 300 << 30, "remaining": (1 << 40) - (300 << 30)},
        "lastSync": "2026-12-19T08:00:00Z", "queue": {"upload": 0, "delete": 120 if HELD else 0},
        "failed": [], "deletesHeld": 120 if HELD else 0, "deletesUpTo": 77 if HELD else 0,
        "cache": {"blocks": 2048, "limit": 0},
        **({"accountChange": {"count": 3, "unsent": os.path.join(HOME, "OneDrive 2026-12-19 15.04"),
                              "backups": ["DOCUMENTS"]}} if ACCOUNT else {}),
    }


def backup():  # (a folder backed up: "local" is where it was — as daemon/backup.go backupStatus)
    return {"folders": [
        {"key": "DESKTOP", "local": os.path.join(HOME, "Desktop"), "target": os.path.join(MOUNT, "Desktop"), "on": True},
        {"key": "DOCUMENTS", "local": os.path.join(HOME, "Documents"), "target": os.path.join(MOUNT, "Documents"),
         "on": False, "problem": "no-tool"},
        {"key": "PICTURES", "local": os.path.join(HOME, "Pictures"), "target": os.path.join(MOUNT, "Pictures"),
         "on": True, "left": 2},
    ]}


def deleted():  # (recently deleted, as daemon deletedList: Settings' "Recently deleted" rows)
    return {"items": [
        {"item": "d!1", "path": os.path.join(MOUNT, "Documents", "plan.md"), "size": 2048, "at": "2026-12-19T07:30:00Z"},
        {"item": "d!2", "path": os.path.join(MOUNT, "Old photos"), "dir": True, "at": "2026-12-17T21:10:00Z"},
    ]}


def versions():  # (slow as Graph can be: Nautilus' Version history shows it loads meanwhile)
    time.sleep(4)
    return {"versions": [{"id": "2.0", "at": "2026-12-19T07:30:00Z", "size": 2048, "by": "Example User"},
                         {"id": "1.0", "at": "2026-12-17T02:00:00Z", "size": 1536, "by": "Example User"}]}


ANSWERS = {"versions": versions, "pin": lambda: None if REFUSE_PIN else {}, "undelete": lambda: {"restored": os.path.join(MOUNT, "Documents", "plan.md")}, "status": status, "backup": backup, "activity": lambda: {"items": []}, "deleted": deleted}


def serve(conn):
    with conn, conn.makefile("rwb") as f:
        for line in f:
            try:
                req = json.loads(line)
            except ValueError:
                continue
            if req.get("cmd") not in ("status", "activity", "deleted", "backup", "subscribe"):
                print("cmd", json.dumps(req), file=sys.stderr, flush=True)  # (what the shell sent: a click reached it)
            fn = ANSWERS.get(req.get("cmd"), dict)
            res = fn()
            out = {"ok": True, "result": res} if res is not None else {"ok": False, "error": "refused"}
            if "id" in req:
                out["id"] = req["id"]
            f.write((json.dumps(out) + "\n").encode())
            f.flush()


def main():
    run = os.environ.get("XDG_RUNTIME_DIR") or sys.exit("XDG_RUNTIME_DIR is not set")
    os.makedirs(os.path.join(run, "hoangducdt"), mode=0o700, exist_ok=True)
    path = os.path.join(run, "hoangducdt", "gdrive.sock" if GDRIVE else "onedrive.sock")
    if os.path.exists(path):
        sys.exit(path + " exists: a daemon (real or fake) is running there")
    srv = socket.socket(socket.AF_UNIX)
    srv.bind(path)
    os.chmod(path, 0o600)
    srv.listen()
    print("fake daemon on " + path, flush=True)
    try:
        while True:
            conn, _ = srv.accept()
            threading.Thread(target=serve, args=(conn,), daemon=True).start()
    except KeyboardInterrupt:
        pass
    finally:
        os.unlink(path)


if __name__ == "__main__":
    main()
