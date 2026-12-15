// 6.27.1: per VPN profile — its own DNS servers (NetworkManager, nmcli modify by uuid) and a system
// proxy (GNOME proxy settings through gsettings) set while that profile is up, put back after.
const test = require("node:test");
const assert = require("node:assert/strict");
const V = require("../lib/vpnextra.js");

test("parseDns: IPv4 / IPv6 list (comma / space), junk → null, empty → []", () => {
    assert.deepEqual(V.parseDns("1.1.1.1, 9.9.9.9"), { v4: ["1.1.1.1", "9.9.9.9"], v6: [] });
    assert.deepEqual(V.parseDns("2606:4700:4700::1111 8.8.8.8"), { v4: ["8.8.8.8"], v6: ["2606:4700:4700::1111"] });
    assert.deepEqual(V.parseDns("  "), { v4: [], v6: [] });
    for (const bad of ["1.1.1", "300.1.1.1", "-a", "1.1.1.1;rm", "x::y::z"])
        assert.equal(V.parseDns(bad), null, bad);
});

test("dnsArgv: set (ignore the DHCP ones, win over other links) / cleared; bad uuid → null", () => {
    assert.deepEqual(V.dnsArgv("abc-1", { v4: ["1.1.1.1"], v6: [] }), ["nmcli", "connection", "modify", "uuid", "abc-1",
        "ipv4.dns", "1.1.1.1", "ipv4.ignore-auto-dns", "yes", "ipv4.dns-priority", "-50",
        "ipv6.dns", "", "ipv6.ignore-auto-dns", "no", "ipv6.dns-priority", "0"]);
    assert.deepEqual(V.dnsArgv("abc-1", { v4: [], v6: [] }), ["nmcli", "connection", "modify", "uuid", "abc-1",
        "ipv4.dns", "", "ipv4.ignore-auto-dns", "no", "ipv4.dns-priority", "0",
        "ipv6.dns", "", "ipv6.ignore-auto-dns", "no", "ipv6.dns-priority", "0"]);
    assert.equal(V.dnsArgv("--x", { v4: [], v6: [] }), null);
    assert.equal(V.dnsArgv("abc", null), null);
});

test("parseProxy: [http|socks5://]host:port; junk → null; empty → ''", () => {
    assert.deepEqual(V.parseProxy("10.0.0.1:3128"), { scheme: "http", host: "10.0.0.1", port: 3128 });
    assert.deepEqual(V.parseProxy("socks5://proxy.lan:1080"), { scheme: "socks", host: "proxy.lan", port: 1080 });
    assert.deepEqual(V.parseProxy("http://[::1]:8080"), { scheme: "http", host: "::1", port: 8080 });
    assert.equal(V.parseProxy(""), "");
    for (const bad of ["host", "host:0", "host:70000", "ftp://h:1", "h o:1", "a'b:1", "-x:1"]) assert.equal(V.parseProxy(bad), null, bad);
});

test("proxyFor: the proxy of the first active profile that has one", () => {
    const map = { a: "h:1", b: "socks5://s:2" };
    assert.equal(V.proxyFor([{ uuid: "x", active: true }, { uuid: "b", active: true }], map), "socks5://s:2");
    assert.equal(V.proxyFor([{ uuid: "a", active: false }], map), "");
    assert.equal(V.proxyFor(null, map), "");
});

test("proxyOnArgvs / proxyOffArgv: gsettings manual (http + https, or socks) and back", () => {
    const on = V.proxyOnArgvs(V.parseProxy("h.lan:3128"));
    assert.deepEqual(on[0], ["gsettings", "set", "org.gnome.system.proxy.http", "host", "h.lan"]);
    assert.ok(on.some(a => a.join(" ") === "gsettings set org.gnome.system.proxy.https port 3128"));
    assert.deepEqual(on[on.length - 1], ["gsettings", "set", "org.gnome.system.proxy", "mode", "manual"]);
    const s = V.proxyOnArgvs(V.parseProxy("socks5://s:9"));
    assert.ok(s.some(a => a.join(" ") === "gsettings set org.gnome.system.proxy.socks host s"));
    assert.ok(!s.some(a => a[2] === "org.gnome.system.proxy.http"));
    assert.deepEqual(V.proxyOffArgv("auto"), ["gsettings", "set", "org.gnome.system.proxy", "mode", "auto"]);
    assert.deepEqual(V.proxyOffArgv("weird"), ["gsettings", "set", "org.gnome.system.proxy", "mode", "none"]);
});

test("parseDns: NetworkManager's own form IP#server-name (DNS over TLS) and longer lists round-trip", () => {
    const shown = V.dnsText("1.1.1.1#cloudflare-dns.com,8.8.8.8#dns.google\n2606\\:4700\\:4700\\:\\:1111#cloudflare-dns.com\n");
    assert.equal(shown, "1.1.1.1#cloudflare-dns.com, 8.8.8.8#dns.google, 2606:4700:4700::1111#cloudflare-dns.com");
    assert.deepEqual(V.parseDns(shown), { v4: ["1.1.1.1#cloudflare-dns.com", "8.8.8.8#dns.google"], v6: ["2606:4700:4700::1111#cloudflare-dns.com"] });
    assert.equal(V.parseDns("1.1.1.1#bad name"), null);
    assert.equal(V.parseDns("1.1.1.1#-x"), null);
    assert.equal(V.parseDns(Array(17).fill("1.1.1.1").join(" ")), null);
});
