#!/usr/bin/env python3
import json
import os
import socket
import sys
import time

how = open("/run/stub").read().strip() if os.path.exists("/run/stub") else "good"
if how == "dead":
    sys.exit(1)
s = socket.socket(socket.AF_UNIX)
s.connect("/run/sell-login/greeter.sock")
f = s.makefile("rw")
state = json.loads(f.readline())
state["shownMode"] = open("/run/sell-login/mode").read().strip()
with open("/var/lib/sell-greeter/state.json", "w") as out:
    json.dump(state, out)
if how != "slow":
    print(json.dumps({"type": "drawn"}), file=f, flush=True)
    print(json.dumps({"type": "chosen", "user": "an", "session": "idle"}), file=f, flush=True)
if how == "crash":
    time.sleep(1)
    sys.exit(1)
for _ in f:
    pass
