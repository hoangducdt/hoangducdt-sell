#!/usr/bin/env python3
# Read a web page as plain text for the AI panel (/web <url>). Public addresses only: every
# request, redirects included, is refused when its host resolves to the machine itself, the LAN,
# link-local or another non-public address (exit 3, "blocked" on stderr).
# Usage: web-read.py <http(s) url>   → text on stdout (at most 100 000 characters)
import html
import ipaddress
import re
import socket
import sys
import urllib.parse
import urllib.request


class Blocked(Exception):
    pass


def check(url):
    u = urllib.parse.urlsplit(url)
    if u.scheme not in ("http", "https") or not u.hostname:
        raise Blocked("blocked: only http(s) addresses: " + url)
    try:
        infos = socket.getaddrinfo(u.hostname, u.port or (443 if u.scheme == "https" else 80), proto=socket.IPPROTO_TCP)
    except socket.gaierror as e:
        raise Blocked("blocked: cannot resolve " + u.hostname + ": " + str(e))
    for info in infos:
        ip = ipaddress.ip_address(info[4][0].split("%")[0])
        if not ip.is_global or ip.is_multicast:
            raise Blocked("blocked: " + u.hostname + " is a local / private address (" + str(ip) + ")")


class Redirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        check(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def main():
    url = sys.argv[1]
    try:
        check(url)
        opener = urllib.request.build_opener(Redirects)
        r = opener.open(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 sell"}), timeout=20)
    except Blocked as e:
        print(e, file=sys.stderr)
        return 3
    t = r.read(2000000).decode(r.headers.get_content_charset() or "utf-8", "replace")
    t = re.sub(r"(?is)<(script|style|noscript)[^>]*>.*?</\1>", " ", t)
    t = re.sub(r"(?s)<[^>]+>", " ", t)
    t = html.unescape(re.sub(r"[ \t]+", " ", t))
    print(re.sub(r"\n\s*\n+", "\n\n", t).strip()[:100000])
    return 0


if __name__ == "__main__":
    sys.exit(main())
