const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const G = require("../lib/globaldns.js");

const dotFile = `# hoangducdt-dot (Mạng dây): DNS for every connection. Delete to go back to each network's own.
[global-dns-domain-*]
servers=dns+tls://1.1.1.1#cloudflare-dns.com,dns+tls://1.0.0.1#cloudflare-dns.com,dns+tls://8.8.8.8#dns.google,dns+tls://94.140.14.14#dns.adguard-dns.com,dns+tls://[2606:4700:4700::1111]#cloudflare-dns.com,dns+tls://[2a10:50c0::ad1:ff]#dns.adguard-dns.com

[connection-hoangducdt-dns]
connection.dns-over-tls=1
`;

test("parse: the servers back in NetworkManager's connection form (IP#name), the DoT mode, whose file", () => {
    const c = G.parse(dotFile);
    assert.deepEqual(c.servers.slice(0, 2), ["1.1.1.1#cloudflare-dns.com", "1.0.0.1#cloudflare-dns.com"]);
    assert.equal(c.servers[4], "2606:4700:4700::1111#cloudflare-dns.com");
    assert.equal(c.dot, 1);
    assert.equal(c.ours, true);
    assert.deepEqual(G.parse(""), { servers: [], dot: null, ours: true, exists: false });
    assert.equal(G.parse("[global-dns-domain-*]\nservers=10.0.0.1, dns+udp://[fd00::1]\n").ours, false);
    assert.deepEqual(G.parse("[global-dns-domain-*]\nservers=10.0.0.1,dns+udp://[fd00::1]\n").servers, ["10.0.0.1", "fd00::1"]);
});

test("choice: the preset whose first IPv4 server leads; custom when the set matches; auto when none", () => {
    assert.equal(G.choice(G.parse(dotFile).servers, ""), "cloudflare");
    assert.equal(G.choice([], ""), "auto");
    assert.equal(G.choice(["9.9.9.9#dns.quad9.net", "149.112.112.112#dns.quad9.net"], ""), "quad9");
    assert.equal(G.choice(["10.0.0.1"], "10.0.0.1"), "custom");
    assert.equal(G.choice(["10.0.0.1"], ""), "other");
});

test("next: the picked preset first (with its DoT names), the installer's backups kept; v4 then v6", () => {
    const now = G.parse(dotFile).servers;
    const n = G.next("google", now, "");
    assert.deepEqual(n.slice(0, 2), ["8.8.8.8#dns.google", "8.8.4.4#dns.google"]);
    assert.ok(n.includes("1.1.1.1#cloudflare-dns.com") && n.includes("94.140.14.14#dns.adguard-dns.com"), "backups kept");
    assert.equal(n.filter(x => x.startsWith("8.8.8.8")).length, 1, "no repeat");
    const firstV6 = n.findIndex(x => x.includes(":"));
    assert.ok(n.slice(firstV6).every(x => x.includes(":")), "v4 first, then v6");
    assert.equal(n[firstV6], "2001:4860:4860::8888#dns.google");
    assert.deepEqual(G.next("custom", now, "10.0.0.1, 10.0.0.2"), ["10.0.0.1", "10.0.0.2"]);
    assert.deepEqual(G.next("auto", now, ""), []);
    assert.equal(G.next("custom", now, "junk"), null);
    assert.deepEqual(G.next("quad9", ["10.0.0.1"], "10.0.0.1").every(x => x.includes("quad9")), true);
});

test("fallbacks: the backup providers after the main one, in order; AdGuard known", () => {
    assert.deepEqual(G.fallbacks(G.parse(dotFile).servers), ["google", "adguard"]);
    assert.deepEqual(G.fallbacks(["9.9.9.9#dns.quad9.net", "149.112.112.112#dns.quad9.net"]), []);
    assert.deepEqual(G.fallbacks(["10.0.0.1", "1.1.1.1"]), [], "no preset leads: none");
    assert.equal(G.choice(["94.140.14.14#dns.adguard-dns.com"], ""), "adguard");
});

test("withFallbacks: the main provider, then each backup in the order given (all their servers, DoT names), other servers kept; v4 then v6", () => {
    const now = G.parse(dotFile).servers;
    const n = G.withFallbacks(now, ["quad9", "google"]);
    assert.deepEqual(n.filter(x => !x.includes(":")), ["1.1.1.1#cloudflare-dns.com", "1.0.0.1#cloudflare-dns.com",
        "9.9.9.9#dns.quad9.net", "149.112.112.112#dns.quad9.net", "8.8.8.8#dns.google", "8.8.4.4#dns.google"]);
    assert.equal(n.find(x => x.includes(":")), "2606:4700:4700::1111#cloudflare-dns.com");
    assert.ok(n.slice(n.findIndex(x => x.includes(":"))).every(x => x.includes(":")), "v4 first, then v6");
    assert.deepEqual(G.fallbacks(n), ["quad9", "google"]);
    assert.deepEqual(G.withFallbacks(now, []).filter(x => !x.includes(":")), ["1.1.1.1#cloudflare-dns.com", "1.0.0.1#cloudflare-dns.com"]);
    assert.ok(G.withFallbacks(["1.1.1.1", "10.0.0.9"], ["google"]).includes("10.0.0.9"), "a server of no provider kept");
    assert.equal(G.withFallbacks(now, ["cloudflare"]).filter(x => x.startsWith("1.1.1.1")).length, 1, "the main one is no backup");
    assert.equal(G.withFallbacks(now, ["nope"]), null);
    assert.equal(G.withFallbacks(["10.0.0.1"], ["google"]), null, "no main provider");
});

test("describe: the main provider and the backups by id, null when a server belongs to none", () => {
    assert.deepEqual(G.describe(G.parse(dotFile).servers), { lead: "cloudflare", fallbacks: ["google", "adguard"] });
    assert.deepEqual(G.describe(["9.9.9.9"]), { lead: "quad9", fallbacks: [] });
    assert.equal(G.describe(["1.1.1.1", "10.0.0.1"]), null);
    assert.equal(G.describe([]), null);
});

test("argv: pkexec of the root helper — set <servers> <DoT mode> (kept, else opportunistic with names), clear for auto", () => {
    assert.deepEqual(G.argv(["1.1.1.1#cloudflare-dns.com"], 2), ["pkexec", G.HELPER, "set", "1.1.1.1#cloudflare-dns.com", "2"]);
    assert.deepEqual(G.argv(["1.1.1.1#cloudflare-dns.com"], null), ["pkexec", G.HELPER, "set", "1.1.1.1#cloudflare-dns.com", "1"]);
    assert.deepEqual(G.argv(["10.0.0.1"], null), ["pkexec", G.HELPER, "set", "10.0.0.1", "0"]);
    assert.deepEqual(G.argv([], 1), ["pkexec", G.HELPER, "clear"]);
});

const helper = (args, conf) => spawnSync("bash", [path.join(__dirname, "../scripts/nm-dns.sh"), ...args],
    { encoding: "utf8", env: { ...process.env, NM_DNS_CONF: conf, RESOLVED_DNS_CONF: conf + ".resolved", NM_DNS_NO_RELOAD: "1" } });
test("nm-dns.sh: set writes the URIs (DoT names as dns+tls://, [IPv6]) + the DoT mode; clear removes; junk refused; a foreign file untouched", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-nmdns-")), conf = path.join(d, "conf.d", "zz-hoangducdt-dns.conf");
    try {
        let r = helper(["set", "1.1.1.1#cloudflare-dns.com,2606:4700:4700::1111#cloudflare-dns.com,10.0.0.1,fd00::1", "1"], conf);
        assert.equal(r.status, 0, r.stderr);
        const t = fs.readFileSync(conf, "utf8");
        assert.match(t, /^# hoangducdt/);
        assert.match(t, /^servers=dns\+tls:\/\/1\.1\.1\.1#cloudflare-dns\.com,dns\+tls:\/\/\[2606:4700:4700::1111\]#cloudflare-dns\.com,10\.0\.0\.1,fd00::1$/m);
        assert.match(t, /^connection\.dns-over-tls=1$/m);
        assert.deepEqual(G.parse(t).servers, ["1.1.1.1#cloudflare-dns.com", "2606:4700:4700::1111#cloudflare-dns.com", "10.0.0.1", "fd00::1"]);
        assert.equal(helper(["set", "1.1.1.1#cloudflare-dns.com", "0"], conf).status, 0);
        assert.match(fs.readFileSync(conf, "utf8"), /^servers=1\.1\.1\.1$/m);
        for (const bad of [["set", "1.1.1.1;rm -rf /", "1"], ["set", "1.1.1.1\nservers=6.6.6.6", "1"], ["set", "", "1"], ["set", "1.1.1.1", "3"],
                           ["set", "1.1.1.1#bad name", "1"], ["set", Array(40).fill("1.1.1.1").join(","), "1"], ["nope"]])
            assert.notEqual(helper(bad, conf).status, 0, JSON.stringify(bad));
        assert.match(fs.readFileSync(conf, "utf8"), /^servers=1\.1\.1\.1$/m, "a refused call changes nothing");
        assert.equal(helper(["clear"], conf).status, 0);
        assert.throws(() => fs.readFileSync(conf), { code: "ENOENT" });
        assert.equal(helper(["clear"], conf).status, 0, "nothing to clear: fine");
        fs.writeFileSync(conf, dotFile);
        assert.equal(helper(["set", "9.9.9.9", "0"], conf).status, 0);
        fs.writeFileSync(conf, "[global-dns-domain-*]\nservers=10.9.9.9\n");
        assert.notEqual(helper(["set", "9.9.9.9", "0"], conf).status, 0);
        assert.notEqual(helper(["clear"], conf).status, 0);
        assert.equal(fs.readFileSync(conf, "utf8"), "[global-dns-domain-*]\nservers=10.9.9.9\n");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("nm-dns.sh: the servers and the DoT mode also go to systemd-resolved (resolved.conf.d drop-in); clear removes it", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-nmdns-")), conf = path.join(d, "conf.d", "zz-hoangducdt-dns.conf"), rconf = path.join(d, "resolved.conf.d", "zz-hoangducdt-dns.conf");
    const run = args => spawnSync("bash", [path.join(__dirname, "../scripts/nm-dns.sh"), ...args],
        { encoding: "utf8", env: { ...process.env, NM_DNS_CONF: conf, RESOLVED_DNS_CONF: rconf, NM_DNS_NO_RELOAD: "1" } });
    try {
        assert.equal(run(["set", "1.1.1.1#cloudflare-dns.com,2606:4700:4700::1111#cloudflare-dns.com,10.0.0.1", "2"]).status, 0);
        const t = fs.readFileSync(rconf, "utf8");
        assert.match(t, /^# hoangducdt/);
        assert.match(t, /^\[Resolve\]$/m);
        assert.match(t, /^DNS=1\.1\.1\.1#cloudflare-dns\.com 2606:4700:4700::1111#cloudflare-dns\.com 10\.0\.0\.1$/m);
        assert.match(t, /^DNSOverTLS=yes$/m);
        assert.match(t, /^Domains=~\.$/m);
        assert.match(t, /^FallbackDNS=$/m);
        assert.equal(run(["set", "9.9.9.9#dns.quad9.net", "1"]).status, 0);
        assert.match(fs.readFileSync(rconf, "utf8"), /^DNSOverTLS=opportunistic$/m);
        assert.equal(run(["set", "9.9.9.9#dns.quad9.net", "0"]).status, 0);
        assert.match(fs.readFileSync(rconf, "utf8"), /^DNS=9\.9\.9\.9\nDNSOverTLS=no$/m);
        assert.equal(run(["clear"]).status, 0);
        assert.throws(() => fs.readFileSync(rconf), { code: "ENOENT" });
        fs.writeFileSync(rconf, "[Resolve]\nDNS=10.9.9.9\n");
        assert.notEqual(run(["set", "9.9.9.9", "0"]).status, 0);
        assert.equal(fs.readFileSync(rconf, "utf8"), "[Resolve]\nDNS=10.9.9.9\n");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("nm-dns: installed as a root helper with its own polkit action, removed on uninstall", () => {
    const inst = fs.readFileSync(path.join(__dirname, "../scripts/install.sh"), "utf8");
    assert.match(inst, /"scripts\/nm-dns\.sh:\$SYSROOT\/usr\/lib\/hoangducdt\/nm-dns:755"/);
    assert.match(inst, /"\$sys\/usr\/lib\/hoangducdt\/nm-dns"/);
    const pol = fs.readFileSync(path.join(__dirname, "../packages/polkit/org.hoangducdt.sell.policy"), "utf8");
    assert.match(pol, /org\.freedesktop\.policykit\.exec\.path">\/usr\/lib\/hoangducdt\/nm-dns</);
    assert.equal(G.HELPER, "/usr/lib/hoangducdt/nm-dns");
});

test("resolved(): resolvectl status's Global DNS servers and DoT mode; notApplied when the file's choice is not in effect", () => {
    const none = "Global\n           Protocols: -LLMNR mDNS=resolve -DNSOverTLS DNSSEC=no/unsupported\n    resolv.conf mode: foreign\n"
        + "  Current DNS Server: 1.1.1.1#cloudflare-dns.com\nFallback DNS Servers: 9.9.9.9#dns.quad9.net 2620:fe::9#dns.quad9.net\n"
        + "                      1.1.1.1#cloudflare-dns.com\n\nLink 2 (eth0)\n    Current Scopes: DNS\n         DNS Servers: 192.168.1.1\n";
    assert.deepEqual(G.resolved(none), { servers: [], dot: 0 });
    const on = "Global\n           Protocols: -LLMNR mDNS=resolve +DNSOverTLS DNSSEC=no/unsupported\n"
        + "  Current DNS Server: 1.1.1.1#cloudflare-dns.com\n         DNS Servers: 1.1.1.1#cloudflare-dns.com 1.0.0.1#cloudflare-dns.com\n"
        + "                      2606:4700:4700::1111#cloudflare-dns.com\n          DNS Domain: ~.\nLink 2 (eth0)\n";
    assert.deepEqual(G.resolved(on), { servers: ["1.1.1.1#cloudflare-dns.com", "1.0.0.1#cloudflare-dns.com", "2606:4700:4700::1111#cloudflare-dns.com"], dot: 2 });
    assert.equal(G.resolved("Global\n  Protocols: +LLMNR DNSOverTLS=opportunistic\n").dot, 1);
    assert.equal(G.resolved(""), null);
    assert.equal(G.resolved("Failed to get global data: Unit dbus-org.freedesktop.resolve1.service not found."), null);
    const file = G.parse("# hoangducdt\n[global-dns-domain-*]\nservers=dns+tls://1.1.1.1#cloudflare-dns.com,dns+tls://1.0.0.1#cloudflare-dns.com\n");
    assert.equal(G.notApplied(file, G.resolved(none)), true);
    assert.equal(G.notApplied(file, G.resolved(on)), false);
    assert.equal(G.notApplied(file, null), false, "resolved not in use: nothing to say");
    assert.equal(G.notApplied(G.parse(""), G.resolved(none)), false, "no shared DNS chosen");
});

const ADDRESS_CASES = {
    good: ["1.1.1.1", "255.255.255.255", "0.0.0.0", "10.0.0.1#dns.example", "::1", "fd00::1", "2606:4700:4700::1111#cloudflare-dns.com",
        "2606:4700:4700:0:0:0:0:1111", "1:2:3:4:5:6:7::", "::ffff:1"],
    bad: ["999.1.1.1", "256.0.0.1", "08.8.8.8", "010.1.1.1", "1.1.1", "1.1.1.1.1", ":::", "1:2::3::4", "1:2:3:4:5:6:7:8:9", "1:2:3:4:5:6:7", "12345::1", "g::1", ":1::2", "1::2:", "::#name"],
};

test("next('custom') and nm-dns.sh agree on which addresses are real: one table for both (F2)", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-nmdns-")), conf = path.join(d, "conf.d", "zz-hoangducdt-dns.conf");
    try {
        for (const a of ADDRESS_CASES.good) {
            assert.notEqual(G.next("custom", [], a), null, "js good " + a);
            assert.equal(helper(["set", a, "0"], conf).status, 0, "helper good " + a);
        }
        for (const a of ADDRESS_CASES.bad) {
            assert.equal(G.next("custom", [], a), null, "js bad " + a);
            assert.notEqual(helper(["set", a, "0"], conf).status, 0, "helper bad " + a);
        }
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
