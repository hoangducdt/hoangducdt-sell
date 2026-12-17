#!/usr/bin/env python3
"""LAN file sharing that LocalSend devices understand (protocol v2; credits in CREDITS.md).

  localsend.py discover <seconds> <alias>          devices on the network, one JSON line each
  localsend.py send <ip> <port> <http|https> <alias> <file>...

Every line on stdout is one JSON object with "t":
  device    {ip, alias, deviceType, deviceModel, port, protocol, fingerprint}
  progress  {sent, total}            (bytes, every ~2 % of the whole)
  done      {}                       (sent, or nothing to send: the receiver already had it)
  error     {code}                   rejected | pin | busy | unreachable | bad-file | http-<status>
  warn      {code}                   port (53317 taken: answers only from devices that reply by multicast)
Standard library only. Docs: docs/6.131-localsend.md.
"""
import http.client
import json
import mimetypes
import os
import socket
import ssl
import struct
import sys
import time
import uuid
from urllib.parse import quote

GROUP, PORT = "224.0.0.167", 53317
VERSION = "2.1"
FINGERPRINT = uuid.uuid4().hex   # (http mode: a random string; also how our own announce is told apart)


def say(kind, **kw):
    kw["t"] = kind
    sys.stdout.write(json.dumps(kw, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def info(alias, port=PORT, protocol="https"):
    return {"alias": alias, "version": VERSION, "deviceModel": "Linux", "deviceType": "desktop",
            "fingerprint": FINGERPRINT, "port": port, "protocol": protocol, "download": False}


def device_of(msg, ip):
    """An announcement (bytes) → a device dict, or None (junk, our own)."""
    try:
        d = json.loads(msg.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return None
    if not isinstance(d, dict) or not isinstance(d.get("alias"), str) or d.get("fingerprint") == FINGERPRINT:
        return None
    port = d.get("port") if isinstance(d.get("port"), int) and 0 < d.get("port") < 65536 else PORT
    proto = d.get("protocol") if d.get("protocol") in ("http", "https") else "https"
    return {"ip": ip, "alias": d["alias"][:64], "deviceType": str(d.get("deviceType") or "")[:16],
            "deviceModel": str(d.get("deviceModel") or "")[:32], "port": port, "protocol": proto,
            "fingerprint": str(d.get("fingerprint") or "")[:128]}


def discover(seconds, alias):
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    if hasattr(socket, "SO_REUSEPORT"):
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
    try:
        s.bind(("", PORT))
    except OSError:
        say("warn", code="port")
        s.bind(("", 0))
    try:
        s.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP, struct.pack("4sl", socket.inet_aton(GROUP), socket.INADDR_ANY))
    except OSError:
        pass
    s.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_TTL, 1)
    announce = json.dumps(dict(info(alias), announce=True)).encode()
    seen, end, next_ann = set(), time.monotonic() + seconds, 0.0
    while True:
        now = time.monotonic()
        if now >= end:
            break
        if now >= next_ann:   # twice: a lost datagram is common on Wi-Fi
            try:
                s.sendto(announce, (GROUP, PORT))
            except OSError:
                pass
            next_ann = now + 1.5 if next_ann == 0.0 else end
        s.settimeout(max(0.05, min(end, next_ann) - now))
        try:
            msg, (ip, _) = s.recvfrom(65535)
        except socket.timeout:
            continue
        except OSError:
            break
        d = device_of(msg, ip)
        if d and (d["fingerprint"] or ip) not in seen:
            seen.add(d["fingerprint"] or ip)
            say("device", **d)


def connect(ip, port, protocol, timeout=10):
    if protocol == "https":
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE   # (devices use self-signed certificates, as LocalSend does)
        return http.client.HTTPSConnection(ip, port, timeout=timeout, context=ctx)
    return http.client.HTTPConnection(ip, port, timeout=timeout)


ERRORS = {401: "pin", 403: "rejected", 409: "busy"}


def send(ip, port, protocol, alias, paths):
    files, by_id = {}, {}
    for p in paths:
        if not os.path.isfile(p):
            say("error", code="bad-file")
            return 1
        fid = uuid.uuid4().hex
        files[fid] = {"id": fid, "fileName": os.path.basename(p), "size": os.path.getsize(p),
                      "fileType": mimetypes.guess_type(p)[0] or "application/octet-stream"}
        by_id[fid] = p
    body = json.dumps({"info": info(alias, protocol=protocol), "files": files}).encode()
    try:
        c = connect(ip, port, protocol, timeout=70)   # (the receiver's user has time to answer)
        c.request("POST", "/api/localsend/v2/prepare-upload", body, {"Content-Type": "application/json"})
        r = c.getresponse()
        data = r.read()
    except (OSError, http.client.HTTPException):
        say("error", code="unreachable")
        return 1
    if r.status == 204:
        say("done")
        return 0
    if r.status != 200:
        say("error", code=ERRORS.get(r.status, "http-%d" % r.status))
        return 1
    try:
        ans = json.loads(data)
        session, tokens = ans["sessionId"], ans.get("files") or {}
    except (ValueError, KeyError, TypeError):
        say("error", code="http-200")
        return 1
    total = sum(files[f]["size"] for f in tokens if f in files)
    sent, last = 0, -1
    for fid, token in tokens.items():
        if fid not in files:
            continue
        q = "&".join("%s=%s" % (k, quote(str(v), safe="")) for k, v in (("sessionId", session), ("fileId", fid), ("token", token)))
        try:
            c = connect(ip, port, protocol, timeout=30)
            c.putrequest("POST", "/api/localsend/v2/upload?" + q)
            c.putheader("Content-Length", str(files[fid]["size"]))
            c.putheader("Content-Type", "application/octet-stream")
            c.endheaders()
            with open(by_id[fid], "rb") as f:
                while True:
                    chunk = f.read(256 * 1024)
                    if not chunk:
                        break
                    c.send(chunk)
                    sent += len(chunk)
                    pct = sent * 50 // max(1, total)
                    if pct != last:
                        last = pct
                        say("progress", sent=sent, total=total)
            r = c.getresponse()
            r.read()
        except (OSError, http.client.HTTPException):
            say("error", code="unreachable")
            return 1
        if r.status != 200:
            say("error", code=ERRORS.get(r.status, "http-%d" % r.status))
            return 1
    say("done")
    return 0


def name(alias):
    return alias.strip() or socket.gethostname() or "Linux"


def main(argv):
    if len(argv) >= 3 and argv[0] == "discover":
        discover(max(0.5, min(30.0, float(argv[1]))), name(argv[2]))
        return 0
    if len(argv) >= 6 and argv[0] == "send":
        return send(argv[1], int(argv[2]), argv[3], name(argv[4]), argv[5:])
    sys.stderr.write(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
