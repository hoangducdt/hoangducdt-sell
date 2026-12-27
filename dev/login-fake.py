#!/usr/bin/env python3
import json
import os
import socketserver
import sys
import threading

folder = sys.argv[1]
state = {
    "type": "state", "mode": "full", "host": "sell",
    "users": [{"name": "an", "full": "An", "uid": 1000, "icon": "", "signedIn": True}, {"name": "binh", "full": "Bình", "uid": 1001, "icon": "", "signedIn": False}],
    "sessions": [{"id": "niri", "name": "Niri"}, {"id": "sell-safe", "name": "Safe"}],
    "last": {"user": "binh", "sessions": {"binh": "niri"}}, "prefer": "", "ended": "", "reason": "", "canLeave": True,
}


def log(*words):
    print(*words, file=sys.stderr, flush=True)


class Service(socketserver.StreamRequestHandler):
    def handle(self):
        self.wfile.write((json.dumps(state) + "\n").encode())
        for line in self.rfile:
            log("service", line.decode().strip())


class Pam(socketserver.StreamRequestHandler):
    def ask(self, line):
        self.wfile.write((line + "\n").encode())
        return self.rfile.readline().decode().rstrip("\n")

    def handle(self):
        user = self.rfile.readline().decode().rstrip("\n")
        if user == ":back":
            log("pam back")
            self.wfile.write(b"done 1\n")
            return
        session = self.rfile.readline().decode().rstrip("\n")
        answer = self.ask("secret Password:")
        log("pam", user, session, "right" if answer == "mk-" + user else "wrong")
        if answer == "code":
            answer = "mk-" + user if self.ask("ask One-time code:") == "123" else ""
        self.wfile.write(b"done 1\n" if answer == "mk-" + user else b"failed Authentication failure\n")


class Server(socketserver.ThreadingUnixStreamServer):
    daemon_threads = True


os.makedirs(folder + "/sell-login", exist_ok=True)
for path in ("sell-login/greeter.sock", "sell-login-pam.sock"):
    if os.path.exists(f"{folder}/{path}"):
        os.unlink(f"{folder}/{path}")
threading.Thread(target=Server(folder + "/sell-login/greeter.sock", Service).serve_forever, daemon=True).start()
Server(folder + "/sell-login-pam.sock", Pam).serve_forever()
