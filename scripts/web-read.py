#!/usr/bin/env python3
# Read a web page as plain text for the AI panel (/web <url>). Public addresses only: every
# request, redirects included, is refused when its host resolves to the machine itself, the LAN,
# link-local or another non-public address (exit 3, "blocked" on stderr). The connection goes to
# the very addresses that were checked (no second lookup a short-TTL name could answer differently).
# Usage: web-read.py <http(s) url>   → text on stdout (at most 100 000 characters)
import html
import http.client
import ipaddress
import re
import socket
import sys
import urllib.parse
import urllib.error
import urllib.request


class Blocked(Exception):
    pass


def public_addresses(host, port):
    """getaddrinfo results for host, all public; Blocked otherwise"""
    try:
        infos = socket.getaddrinfo(host, port, proto=socket.IPPROTO_TCP)
    except socket.gaierror as e:
        raise Blocked("blocked: cannot resolve " + host + ": " + str(e)) from e
    for info in infos:
        ip = ipaddress.ip_address(info[4][0].split("%")[0])
        if not ip.is_global or ip.is_multicast:
            raise Blocked("blocked: " + host + " is a local / private address (" + str(ip) + ")")
    return infos


def check(url):
    u = urllib.parse.urlsplit(url)
    if u.scheme not in ("http", "https") or not u.hostname:
        raise Blocked("blocked: only http(s) addresses: " + url)
    public_addresses(u.hostname, u.port or (443 if u.scheme == "https" else 80))


def guarded_connection(address, timeout=socket._GLOBAL_DEFAULT_TIMEOUT, source_address=None, **_):
    """socket.create_connection, but resolving once and connecting only to the checked addresses"""
    host, port = address
    err = None
    for family, kind, proto, _name, addr in public_addresses(host, port):
        sock = socket.socket(family, kind, proto)
        try:
            if timeout is not socket._GLOBAL_DEFAULT_TIMEOUT:
                sock.settimeout(timeout)
            if source_address:
                sock.bind(source_address)
            sock.connect(addr)
            return sock
        except OSError as e:
            err = e
            sock.close()
    raise err or OSError("no address for " + host)


class GuardedHTTP(http.client.HTTPConnection):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self._create_connection = guarded_connection


class GuardedHTTPS(http.client.HTTPSConnection):
    # TLS still wraps with server_hostname = the name (certificate checked against it)
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self._create_connection = guarded_connection


def via_proxy(req):
    """True when ProxyHandler sent this request to a proxy (the proxy connects to the host; the
    connection made here goes to the proxy, which may well be local). Decided per request, after
    no_proxy and the scheme were applied: an http:// URL with only https_proxy set, or a host in
    no_proxy, goes out directly and must stay guarded."""
    return bool(req._tunnel_host) or req.has_proxy()


class GuardedHTTPHandler(urllib.request.HTTPHandler):
    def http_open(self, req):
        return self.do_open(http.client.HTTPConnection if via_proxy(req) else GuardedHTTP, req)


class GuardedHTTPSHandler(urllib.request.HTTPSHandler):
    def https_open(self, req):
        return self.do_open(http.client.HTTPSConnection if via_proxy(req) else GuardedHTTPS, req, context=self._context)


class Redirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        check(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def main():
    url = sys.argv[1]
    try:
        check(url)
        # every request (redirects too) is guarded unless that very request goes to a proxy (see via_proxy)
        r = urllib.request.build_opener(Redirects, GuardedHTTPHandler, GuardedHTTPSHandler).open(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 sell"}), timeout=20)
    except Blocked as e:
        print(e, file=sys.stderr)
        return 3
    # (an HTTP error or no network: one line, never a traceback the panel can't show — audit 4 R1#L2)
    except urllib.error.HTTPError as e:
        print(f"HTTP {e.code} {e.reason}", file=sys.stderr)
        return 4
    except (urllib.error.URLError, OSError, ValueError) as e:
        print(str(getattr(e, "reason", e)), file=sys.stderr)
        return 5
    t = r.read(2000000).decode(r.headers.get_content_charset() or "utf-8", "replace")
    t = re.sub(r"(?is)<(script|style|noscript)[^>]*>.*?</\1>", " ", t)
    t = re.sub(r"(?s)<[^>]+>", " ", t)
    t = html.unescape(re.sub(r"[ \t]+", " ", t))
    print(re.sub(r"\n\s*\n+", "\n\n", t).strip()[:100000])
    return 0


if __name__ == "__main__":
    sys.exit(main())
