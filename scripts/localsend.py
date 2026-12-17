#!/usr/bin/env python3
"""LAN file sharing that LocalSend devices understand (protocol v2; credits in CREDITS.md).

  localsend.py discover <seconds> <alias>          devices on the network, one JSON line each
  localsend.py send <ip> <port> <http|https> <alias> <file>...
  localsend.py receive <port> <http|https> <alias> <folder|""> <state folder> [nomc]
  localsend.py cert <state folder>                 make the certificate once; print its fingerprint

Every line on stdout is one JSON object with "t":
  device    {ip, alias, deviceType, deviceModel, port, protocol, fingerprint}
  progress  {sent, total}            (bytes, every ~2 % of the whole)
  done      {}                       (sent, or nothing to send: the receiver already had it)
  error     {code}                   rejected | pin | busy | unreachable | bad-file | http-<status>
  warn      {code}                   port (53317 taken: answers only from devices that reply by multicast)
receive also prints
  ready     {port, fingerprint}
  ask       {id, alias, ip, files: [{name, size}], total}   answered on stdin: "accept <id>" | "reject <id>"
                                     (no answer in 60 s = reject)
  recv      {id, name, path}         one file saved
  finished  {id, count, dir}         every accepted file of that transfer is saved
  cancelled {id}
Standard library only. Docs: docs/6.131-localsend.md.
"""
import hashlib
import http.client
import http.server
import json
import mimetypes
import re
import os
import secrets
import socket
import ssl
import struct
import subprocess
import sys
import threading
import time
import unicodedata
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


# ── receiving ──

ASK_SECONDS = int(os.environ.get("SELL_LS_ASK_SECONDS", "60"))   # (the env: tests only)
MAX_FILES = 10000
MAX_JSON = 4 * 1024 * 1024


def cert(state):
    """The certificate (made once, its key 0600) → (cert path, key path, fingerprint)."""
    os.makedirs(state, exist_ok=True)
    crt, key = os.path.join(state, "localsend-cert.pem"), os.path.join(state, "localsend-key.pem")
    if not (os.path.isfile(crt) and os.path.isfile(key)):
        old = os.umask(0o077)
        try:
            subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", crt,
                            "-days", "3650", "-subj", "/CN=LocalSend User"], check=True,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        finally:
            os.umask(old)
    os.chmod(key, 0o600)
    with open(crt) as f:
        der = ssl.PEM_cert_to_DER_cert(f.read())
    return crt, key, hashlib.sha256(der).hexdigest().upper()


def safe_name(name):
    """The last part of a sent name, without control characters nor format / line / paragraph
    separators (Cc, Cf — bidi controls, zero-width —, Zl, Zp: "photo\u202egnp.desktop" would read as
    "photoptoksed.png" — audit 10 R1#6); never empty, ".", ".."."""
    n = str(name).replace("\\", "/").split("/")[-1]
    n = "".join(c for c in n if unicodedata.category(c) not in ("Cc", "Cf", "Zl", "Zp")).strip()[:200]
    return n if n not in ("", ".", "..") else "file"


def open_free(folder, name):
    """A new file in folder under name, or name (1), name (2)… — never an existing one (O_EXCL)."""
    base, ext = os.path.splitext(name)
    if base == "":
        base, ext = name, ""
    for i in range(0, 10000):
        p = os.path.join(folder, name if i == 0 else "%s (%d)%s" % (base, i, ext))
        try:
            return p, os.fdopen(os.open(p, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644), "wb")
        except FileExistsError:
            continue
    raise OSError("no free name")


def download_dir():
    try:
        d = subprocess.run(["xdg-user-dir", "DOWNLOAD"], capture_output=True, text=True, timeout=5).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        d = ""
    if not d or d == os.path.expanduser("~") or not os.path.isdir(d):
        d = os.path.expanduser("~/Downloads")
    os.makedirs(d, exist_ok=True)
    return d


class Receiver:
    def __init__(self, me, folder):
        self.me, self.folder = me, folder
        self.lock = threading.Lock()
        self.session = None          # {id, ip, files, tokens, left, count, at}
        self.asking = None           # {id, event, answer}

    def busy(self):
        s = self.session
        if s and time.monotonic() - s["at"] > 600:   # (a sender that went away)
            self.session = None
        return self.asking is not None or self.session is not None

    def answer(self, line):
        parts = line.split()
        a = self.asking
        if len(parts) == 2 and a and parts[1] == a["id"] and parts[0] in ("accept", "reject"):
            a["answer"] = parts[0]
            a["event"].set()


def make_handler(rcv):
    class H(http.server.BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        server_version = "LocalSend"
        timeout = 60   # (a peer that stops sending mid-request frees its thread)

        def log_message(self, *a):
            pass

        def reply(self, code, obj=None):
            body = b"" if obj is None else json.dumps(obj).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            if code >= 400:
                self.send_header("Connection", "close")
                self.close_connection = True
            self.end_headers()
            self.wfile.write(body)

        def body_json(self):
            n = int(self.headers.get("Content-Length") or 0)
            if n <= 0 or n > MAX_JSON:
                return None
            try:
                return json.loads(self.rfile.read(n))
            except ValueError:
                return None

        def do_GET(self):
            u = self.path.split("?")[0]
            if u in ("/api/localsend/v2/info", "/api/localsend/v1/info"):
                return self.reply(200, rcv.me)
            self.reply(404)

        def do_POST(self):
            u, _, q = self.path.partition("?")
            qs = dict(x.split("=", 1) for x in q.split("&") if "=" in x)
            if u == "/api/localsend/v2/register":
                self.body_json()
                return self.reply(200, rcv.me)
            if u == "/api/localsend/v2/prepare-upload":
                return self.prepare()
            if u == "/api/localsend/v2/upload":
                return self.upload(qs)
            if u == "/api/localsend/v2/cancel":
                with rcv.lock:
                    s = rcv.session
                    if s and s["ip"] == self.client_address[0]:
                        rcv.session = None
                        say("cancelled", id=s["id"])
                return self.reply(200)
            self.reply(404)

        def prepare(self):
            b = self.body_json()
            info = b.get("info") if isinstance(b, dict) else None
            files = b.get("files") if isinstance(b, dict) else None
            if not isinstance(info, dict) or not isinstance(files, dict) or not 0 < len(files) <= MAX_FILES:
                return self.reply(400)
            clean = {}
            for fid, m in files.items():
                if not isinstance(m, dict) or not isinstance(m.get("size"), int) or m["size"] < 0:
                    return self.reply(400)
                clean[str(fid)[:128]] = {"name": safe_name(m.get("fileName", "file")), "size": m["size"],
                                         "sha256": m.get("sha256") if isinstance(m.get("sha256"), str) else None}
            ip = self.client_address[0]
            with rcv.lock:
                if rcv.busy():
                    return self.reply(409)
                aid = uuid.uuid4().hex[:12]
                rcv.asking = {"id": aid, "event": threading.Event(), "answer": "reject"}
            say("ask", id=aid, alias=str(info.get("alias") or ip)[:64], ip=ip,
                files=[{"name": m["name"], "size": m["size"]} for m in clean.values()],
                total=sum(m["size"] for m in clean.values()))
            answered = rcv.asking["event"].wait(ASK_SECONDS)
            if not answered:   # (the shell drops that ask's notification — audit 10 R1#1)
                say("expired", id=aid)
            with rcv.lock:
                ok = rcv.asking["answer"] == "accept"
                rcv.asking = None
                if not ok:
                    return self.reply(403)
                tokens = {fid: uuid.uuid4().hex for fid in clean}
                rcv.session = {"id": aid, "ip": ip, "files": clean, "tokens": tokens, "left": set(clean),
                               "count": 0, "at": time.monotonic()}
            self.reply(200, {"sessionId": aid, "files": tokens})

        def upload(self, qs):
            sid, fid, tok = qs.get("sessionId"), qs.get("fileId"), qs.get("token")
            if not (sid and fid and tok):
                return self.reply(400)
            with rcv.lock:
                s = rcv.session
                if not s or s["id"] != sid or s["ip"] != self.client_address[0] or s["tokens"].get(fid) != tok or fid not in s["left"]:
                    return self.reply(403)
                s["left"].discard(fid)   # (one upload per file)
                s["at"] = time.monotonic()
                meta = s["files"][fid]
            size = meta["size"]
            n = self.headers.get("Content-Length")
            if n is None or not n.isdigit() or int(n) != size:
                return self.reply(400)
            try:
                path, f = open_free(rcv.folder, meta["name"])
            except OSError:
                return self.reply(500)
            h, got = hashlib.sha256(), 0
            try:
                with f:
                    while got < size:
                        chunk = self.rfile.read(min(256 * 1024, size - got))
                        if not chunk:
                            break
                        f.write(chunk)
                        h.update(chunk)
                        got += len(chunk)
            except OSError:
                got = -1
            if got != size or (meta["sha256"] and meta["sha256"].lower() != h.hexdigest()):
                os.unlink(path)
                return self.reply(422 if got == size else 400)
            say("recv", id=sid, name=os.path.basename(path), path=path)
            with rcv.lock:
                s = rcv.session
                if s and s["id"] == sid:
                    s["count"] += 1
                    if not s["left"]:
                        say("finished", id=sid, count=s["count"], dir=rcv.folder)
                        rcv.session = None
            self.reply(200)
    return H


def answer_multicast(me):
    """Answers announcements (announce: true) by multicast (announce: false), as LocalSend's fallback."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    if hasattr(socket, "SO_REUSEPORT"):
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
    try:
        s.bind(("", PORT))
        s.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP, struct.pack("4sl", socket.inet_aton(GROUP), socket.INADDR_ANY))
    except OSError:
        say("warn", code="port")
        return
    s.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_TTL, 1)
    reply = json.dumps(dict(me, announce=False)).encode()
    try:
        s.sendto(json.dumps(dict(me, announce=True)).encode(), (GROUP, PORT))
    except OSError:
        pass
    while True:
        try:
            msg, _ = s.recvfrom(65535)
            d = json.loads(msg.decode("utf-8"))
        except (OSError, ValueError, UnicodeDecodeError):
            continue
        if isinstance(d, dict) and d.get("announce") is True and d.get("fingerprint") != me["fingerprint"]:
            try:
                s.sendto(reply, (GROUP, PORT))
            except OSError:
                pass


class TLSServer(http.server.ThreadingHTTPServer):
    """TLS per connection, in that connection's own thread and within HANDSHAKE_SECONDS: with the
    listening socket wrapped, the handshake ran in accept() with no timeout and one TCP connection that
    sends nothing stopped every other device (audit 10 R2#7)."""
    tls = None

    def finish_request(self, request, client_address):
        if not self.tls:
            return super().finish_request(request, client_address)
        request.settimeout(HANDSHAKE_SECONDS)
        try:
            conn = self.tls.wrap_socket(request, server_side=True)
        except (OSError, ssl.SSLError):
            return None
        try:
            conn.settimeout(None)
            return super().finish_request(conn, client_address)
        finally:
            conn.close()


HANDSHAKE_SECONDS = 10


def receive(port, protocol, alias, folder, state, multicast):
    global FINGERPRINT
    folder = os.path.abspath(os.path.expanduser(folder)) if folder else download_dir()
    os.makedirs(folder, exist_ok=True)
    ctx = None
    if protocol == "https":
        crt, key, FINGERPRINT = cert(state)
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(crt, key)
    me = info(name(alias, FINGERPRINT or ""), port, protocol)
    rcv = Receiver(me, folder)
    srv = TLSServer(("", port), make_handler(rcv))
    srv.daemon_threads = True
    srv.tls = ctx
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    if multicast:
        threading.Thread(target=answer_multicast, args=(me,), daemon=True).start()
    say("ready", port=port, fingerprint=FINGERPRINT)
    for line in sys.stdin:   # (stdin closed: the shell went away → stop)
        rcv.answer(line)
    return 0


def name(alias, fingerprint=""):
    """The name other devices see: the alias, else one made from the certificate's fingerprint (the
    same at every start), else a random one — never the hostname, often its owner's name (audit 10 R2#14)."""
    a = alias.strip()
    if a:
        return a
    fp = re.sub(r"[^0-9A-Fa-f]", "", fingerprint or "")[:6]
    return "Linux-" + (fp.upper() if len(fp) == 6 else secrets.token_hex(3).upper())


def main(argv):
    if len(argv) >= 3 and argv[0] == "discover":
        discover(max(0.5, min(30.0, float(argv[1]))), name(argv[2]))
        return 0
    if len(argv) >= 6 and argv[0] == "send":
        return send(argv[1], int(argv[2]), argv[3], name(argv[4]), argv[5:])
    if len(argv) >= 6 and argv[0] == "receive":
        try:
            return receive(int(argv[1]), argv[2], argv[3], argv[4], argv[5], argv[6:7] != ["nomc"])
        except OSError:
            say("error", code="port")
            return 1
    if len(argv) == 2 and argv[0] == "cert":
        print(cert(argv[1])[2])
        return 0
    sys.stderr.write(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
