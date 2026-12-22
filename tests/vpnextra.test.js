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

test("system proxy: a VPN proxy wins, the shell's own setting comes back after it (6.165.10)", () => {
    const manual = V.baseProxy({ mode: "manual", server: "10.0.0.1:3128", ignore: "localhost, *.lan" });
    const cmds = V.targetArgvs(manual, true).map(a => a.slice(2).join(" "));
    assert.deepEqual(cmds, ["org.gnome.system.proxy ignore-hosts ['localhost', '*.lan']", "org.gnome.system.proxy.socks host ",
        "org.gnome.system.proxy.http host 10.0.0.1", "org.gnome.system.proxy.http port 3128", "org.gnome.system.proxy.https host 10.0.0.1", "org.gnome.system.proxy.https port 3128",
        "org.gnome.system.proxy mode manual"]);
    const vpn = V.targetArgvs("socks5://v:1080", true).map(a => a.slice(2).join(" "));
    assert.ok(vpn.includes("org.gnome.system.proxy.http host ") && vpn.includes("org.gnome.system.proxy.https host "));
    assert.deepEqual(V.targetArgvs("h:1", false), V.proxyOnArgvs(V.parseProxy("h:1")));
    assert.deepEqual(V.targetArgvs(V.baseProxy({ mode: "none" }), true), [["gsettings", "set", "org.gnome.system.proxy", "mode", "none"]]);
    assert.deepEqual(V.targetArgvs(V.baseProxy({ mode: "auto", url: "https://x/p.pac" }), true)[0].slice(3), ["autoconfig-url", "https://x/p.pac"]);
});

test("system proxy: nothing is applied until the settings are complete and safe to pass on (6.165.10)", () => {
    for (const c of [undefined, {}, { mode: "manual" }, { mode: "manual", server: "nope" }, { mode: "manual", server: "h:1", ignore: "a'b" }, { mode: "auto", url: "ftp://x" }, { mode: "auto" }])
        assert.equal(V.baseProxy(c), "", JSON.stringify(c));
    assert.ok(V.targetArgvs(V.baseProxy({ mode: "manual", server: "h:1", ignore: "" }), true)[0].includes("@as []"));
});
