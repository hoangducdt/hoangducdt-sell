const test = require("node:test");
const assert = require("node:assert");
const P = require("../lib/netprofile.js");

const SHOW = `connection.id:Wired
connection.uuid:a6d992ef-3b99-49f0-8b6b-606bbf9162ac
connection.type:802-3-ethernet
connection.interface-name:lan0
connection.autoconnect:yes
ipv4.method:manual
ipv4.addresses:192.186.7.20/24
ipv4.gateway:192.186.7.1
ipv4.dns:1.1.1.1#cloudflare-dns.com,8.8.8.8
ipv4.ignore-auto-dns:no
ipv4.route-metric:-1
ipv6.method:auto
ipv6.addresses:
ipv6.gateway:
ipv6.dns:2606:4700:4700::1111#cloudflare-dns.com
ipv6.ignore-auto-dns:no
ipv6.route-metric:-1
802-3-ethernet.mtu:auto
802-11-wireless.mtu:auto
GENERAL.STATE:activated
GENERAL.DEVICES:lan0

connection.id:Home: 5GHz
connection.uuid:39ee0fba-6bee-443e-9258-cc2e94d19726
connection.type:802-11-wireless
connection.interface-name:
connection.autoconnect:no
ipv4.method:auto
ipv4.addresses:
ipv4.gateway:
ipv4.dns:
ipv4.ignore-auto-dns:yes
ipv4.route-metric:600
ipv6.method:ignore
802-3-ethernet.mtu:auto
802-11-wireless.mtu:1400

connection.id:docker0
connection.uuid:2deb4064-e0df-4231-bc98-136c3d88ef5f
connection.type:bridge
`;

test("parse: wired + Wi-Fi profiles, other types dropped, in-use first", () => {
    const l = P.parse(SHOW);
    assert.strictEqual(l.length, 2);
    const [w, f] = l;
    assert.deepStrictEqual([w.id, w.type, w.active, w.device, w.mtu], ["Wired", "ethernet", true, "lan0", ""]);
    assert.deepStrictEqual(w.v4, { method: "manual", addresses: "192.186.7.20/24", gateway: "192.186.7.1",
        dns: "1.1.1.1#cloudflare-dns.com, 8.8.8.8", ignoreAutoDns: false, metric: "" });
    assert.strictEqual(w.v6.dns, "2606:4700:4700::1111#cloudflare-dns.com");
    assert.deepStrictEqual([f.id, f.type, f.active, f.autoconnect, f.mtu, f.v4.metric, f.v4.ignoreAutoDns, f.v6.method],
        ["Home: 5GHz", "wifi", false, false, "1400", "600", true, "ignore"]);
    assert.deepStrictEqual(P.parse(""), []);
});

test("methods: the profile's own odd one is offered too", () => {
    assert.deepStrictEqual(P.methods(6, "auto").map(m => m.value), ["auto", "manual", "disabled"]);
    assert.deepStrictEqual(P.methods(6, "ignore").map(m => m.value), ["auto", "manual", "disabled", "ignore"]);
});

test("sameSubnet", () => {
    assert.ok(P.sameSubnet("192.0.2.10/24", "192.0.2.1"));
    assert.ok(!P.sameSubnet("192.186.7.20/24", "192.0.2.1"));
    assert.ok(P.sameSubnet("10.0.0.5/8", "10.200.0.1"));
    assert.ok(!P.sameSubnet("10.0.0.5/30", "10.0.0.9"));
});

test("checkFam: bad address / gateway / other subnet / DNS / metric", () => {
    const ok = { method: "manual", addresses: "192.0.2.10/24", gateway: "192.0.2.1", dns: "1.1.1.1", metric: "" };
    assert.strictEqual(P.checkFam(ok, 4), "");
    assert.strictEqual(P.checkFam({ ...ok, addresses: "" }, 4), "addresses");
    assert.strictEqual(P.checkFam({ ...ok, addresses: "192.0.2.10" }, 4), "addresses");
    assert.strictEqual(P.checkFam({ ...ok, addresses: "192.168.1.300/24" }, 4), "addresses");
    assert.strictEqual(P.checkFam({ ...ok, gateway: "192.168.1" }, 4), "gateway");
    assert.strictEqual(P.checkFam({ ...ok, gateway: "192.186.7.1" }, 4), "subnet");
    assert.strictEqual(P.checkFam({ ...ok, dns: "1.1.1.1#bad name" }, 4), "dns");
    assert.strictEqual(P.checkFam({ ...ok, dns: "2606:4700::1111" }, 4), "dns");
    assert.strictEqual(P.checkFam({ ...ok, metric: "-5" }, 4), "metric");
    assert.strictEqual(P.checkFam({ method: "auto", addresses: "", gateway: "", dns: "", metric: "100" }, 4), "");
    assert.strictEqual(P.checkFam({ method: "manual", addresses: "fd00::2/64", gateway: "fd00::1", dns: "2606:4700:4700::1111", metric: "" }, 6), "");
    assert.strictEqual(P.checkFam({ method: "manual", addresses: "fd00::2/129", gateway: "", dns: "", metric: "" }, 6), "addresses");
    assert.deepStrictEqual(P.check({ mtu: "40", v4: ok, v6: { method: "auto" } }), { mtu: "mtu" });
});

test("applyArgvs: the typo fixed → only the changed fields, then up again (in use)", () => {
    const w = P.parse(SHOW)[0], form = P.formOf(w);
    assert.deepStrictEqual(P.applyArgvs(w, form), []);
    form.v4.addresses = "192.0.2.10/24"; form.v4.gateway = "192.0.2.1";
    assert.deepStrictEqual(P.applyArgvs(w, form), [
        ["nmcli", "connection", "modify", "uuid", w.uuid, "ipv4.addresses", "192.0.2.10/24", "ipv4.gateway", "192.0.2.1"],
        ["nmcli", "-w", "30", "connection", "up", "uuid", w.uuid]]);
    assert.ok(form.v4.addresses !== w.v4.addresses, "the form is a copy");
});

test("applyArgvs: back to DHCP drops the static address and gateway", () => {
    const w = P.parse(SHOW)[0], form = P.formOf(w);
    form.v4.method = "auto";
    assert.deepStrictEqual(P.applyArgvs(w, form)[0].slice(5), ["ipv4.method", "auto", "ipv4.addresses", "", "ipv4.gateway", ""]);
});

test("applyArgvs: static IPv4 with no DNS → the gateway; MTU, metric, autoconnect; not in use → no up", () => {
    const f = P.parse(SHOW)[1], form = P.formOf(f);
    Object.assign(form.v4, { method: "manual", addresses: "192.0.2.9/24", gateway: "192.0.2.1", metric: "" });
    form.mtu = ""; form.autoconnect = true;
    assert.deepStrictEqual(P.applyArgvs(f, form), [["nmcli", "connection", "modify", "uuid", f.uuid,
        "connection.autoconnect", "yes", "802-11-wireless.mtu", "0",
        "ipv4.method", "manual", "ipv4.addresses", "192.0.2.9/24", "ipv4.gateway", "192.0.2.1", "ipv4.dns", "192.0.2.1", "ipv4.route-metric", "-1"]]);
});

test("applyArgvs: a bad field or uuid → null", () => {
    const w = P.parse(SHOW)[0], form = P.formOf(w);
    form.v4.gateway = "192.168.9.1";
    assert.strictEqual(P.applyArgvs(w, form), null);
    assert.strictEqual(P.applyArgvs({ ...w, uuid: "-x" }, P.formOf(w)), null);
});

test("DNS chips: which preset the fields hold, and the fields a pick fills", () => {
    const V = require("../lib/vpnextra.js");
    const cf = V.DNS_PRESETS.find(p => p.id === "cloudflare");
    const f = P.dnsFill(cf.servers);
    assert.deepStrictEqual(f, { v4: "1.1.1.1, 1.0.0.1", v6: "2606:4700:4700::1111, 2606:4700:4700::1001" });
    assert.strictEqual(P.dnsPick(V.DNS_PRESETS, f.v4, f.v6), "cloudflare");
    assert.strictEqual(P.dnsPick(V.DNS_PRESETS, "1.0.0.1,1.1.1.1", "2606:4700:4700::1001 2606:4700:4700::1111"), "cloudflare");
    assert.strictEqual(P.dnsPick(V.DNS_PRESETS, "", ""), "auto");
    assert.strictEqual(P.dnsPick(V.DNS_PRESETS, "1.1.1.1#cloudflare-dns.com", ""), "custom");
    assert.deepStrictEqual(P.dnsFill(""), { v4: "", v6: "" });
});

test("shared DNS (6.156.1): every wired / Wi-Fi profile, saved ones too", () => {
    const l = P.parseAll("a1:802-3-ethernet:yes:lan0\nb2:802-11-wireless:no:\nc3:bridge:yes:docker0\nd4:802-11-wireless:yes:wlan0\n");
    assert.deepStrictEqual(l, [{ uuid: "a1", type: "ethernet", active: true, device: "lan0" },
        { uuid: "b2", type: "wifi", active: false, device: "" }, { uuid: "d4", type: "wifi", active: true, device: "wlan0" }]);
});

test("sharedArgvs: servers by family, DoT from the names, reapply when in use; [] = the network's own", () => {
    const s = ["1.1.1.1#cloudflare-dns.com", "2606:4700:4700::1111#cloudflare-dns.com"];
    assert.deepStrictEqual(P.sharedArgvs({ uuid: "a1", active: true, device: "lan0" }, s, null), [
        ["nmcli", "connection", "modify", "uuid", "a1", "ipv4.dns", "1.1.1.1#cloudflare-dns.com", "ipv6.dns", "2606:4700:4700::1111#cloudflare-dns.com",
         "ipv4.ignore-auto-dns", "yes", "ipv6.ignore-auto-dns", "yes", "connection.dns-over-tls", "opportunistic"],
        ["nmcli", "device", "reapply", "lan0"]]);
    assert.deepStrictEqual(P.sharedArgvs({ uuid: "b2", active: false }, [], null), [
        ["nmcli", "connection", "modify", "uuid", "b2", "ipv4.dns", "", "ipv6.dns", "",
         "ipv4.ignore-auto-dns", "no", "ipv6.ignore-auto-dns", "no", "connection.dns-over-tls", "default"]]);
    assert.strictEqual(P.sharedArgvs({ uuid: "b2" }, ["8.8.8.8"], 2)[0].pop(), "yes");
    assert.strictEqual(P.sharedArgvs({ uuid: "b2" }, ["nope"], 0), null);
    assert.strictEqual(P.sharedArgvs({ uuid: "-x" }, [], 0), null);
});

test("needsShared / ownWith", () => {
    const w = P.parse(SHOW)[0];
    assert.ok(P.needsShared(w, ["1.1.1.1"]));
    assert.ok(!P.needsShared(w, ["8.8.8.8", "2606:4700:4700::1111#cloudflare-dns.com", "1.1.1.1#cloudflare-dns.com"]));
    assert.deepStrictEqual(P.ownWith(["a1", "b2"], "a1", true), ["b2", "a1"]);
    assert.deepStrictEqual(P.ownWith(["a1", "b2"], "a1", false), ["b2"]);
    assert.deepStrictEqual(P.ownWith([], "-x", true), []);
});

test("dnsPickFb / dnsFillFb: a preset and its backups in order, custom when the servers are not whole providers", () => {
    const V = require("../lib/vpnextra.js");
    const f = P.dnsFillFb(V.DNS_PRESETS, "cloudflare", ["quad9", "google"]);
    assert.strictEqual(f.v4, "1.1.1.1, 1.0.0.1, 9.9.9.9, 149.112.112.112, 8.8.8.8, 8.8.4.4");
    assert.ok(f.v6.startsWith("2606:4700:4700::1111, 2606:4700:4700::1001, 2620:fe::fe"));
    assert.deepStrictEqual(P.dnsPickFb(V.DNS_PRESETS, f.v4, f.v6), { id: "cloudflare", fallbacks: ["quad9", "google"] });
    assert.deepStrictEqual(P.dnsPickFb(V.DNS_PRESETS, "8.8.8.8, 8.8.4.4", ""), { id: "google", fallbacks: [] }, "IPv4 only: still the provider");
    assert.deepStrictEqual(P.dnsPickFb(V.DNS_PRESETS, "", ""), { id: "auto", fallbacks: [] });
    assert.deepStrictEqual(P.dnsPickFb(V.DNS_PRESETS, "1.1.1.1, 10.0.0.1", ""), { id: "custom", fallbacks: [] });
    assert.deepStrictEqual(P.dnsPickFb(V.DNS_PRESETS, "1.1.1.1", ""), { id: "custom", fallbacks: [] }, "half a provider: custom");
    assert.strictEqual(P.dnsFillFb(V.DNS_PRESETS, "cloudflare", ["cloudflare"]).v4, "1.1.1.1, 1.0.0.1", "the main one is no backup");
    assert.strictEqual(P.dnsFillFb(V.DNS_PRESETS, "nope", []), null);
});

test("metered: read, written, and applied without dropping the connection (6.165.9)", () => {
    const text = "connection.id:Phone\nconnection.uuid:u-1\nconnection.type:802-11-wireless\nconnection.autoconnect:yes\nconnection.metered:unknown\nipv4.method:auto\nipv6.method:auto\n802-11-wireless.mtu:auto\nGENERAL.STATE:activated\nGENERAL.DEVICES:wlan0\n";
    const p = P.parse(text)[0];
    assert.ok(P.FIELDS.includes("connection.metered"));
    assert.equal(p.metered, "unknown");
    assert.deepEqual(P.applyArgvs(p, P.formOf(p)), []);
    const f = Object.assign(P.formOf(p), { metered: "yes" });
    assert.deepEqual(P.applyArgvs(p, f), [["nmcli", "connection", "modify", "uuid", "u-1", "connection.metered", "yes"], ["nmcli", "device", "reapply", "wlan0"]]);
    assert.equal(P.applyArgvs(p, Object.assign({}, f, { mtu: "1400" }))[1].includes("up"), true);
    assert.equal(P.applyArgvs(p, Object.assign({}, f, { metered: "x; reboot" })).length, 0);
});

test("cloned MAC: read for both kinds, only known values or a real address are written, the connection comes up again (6.167.4)", () => {
    const text = "connection.id:Cafe\nconnection.uuid:u-2\nconnection.type:802-11-wireless\nconnection.autoconnect:yes\nipv4.method:auto\nipv6.method:auto\n802-11-wireless.cloned-mac-address:00\\:11\\:22\\:33\\:44\\:55\nGENERAL.STATE:activated\nGENERAL.DEVICES:wlan0\n";
    const p = P.parse(text)[0];
    assert.equal(p.mac, "00:11:22:33:44:55");
    assert.deepEqual(P.applyArgvs(p, P.formOf(p)), []);
    const a = P.applyArgvs(p, Object.assign(P.formOf(p), { mac: "stable" }));
    assert.deepEqual(a[0].slice(5), ["802-11-wireless.cloned-mac-address", "stable"]);
    assert.ok(a[1].includes("up"));
    assert.deepEqual(P.applyArgvs(p, Object.assign(P.formOf(p), { mac: "" }))[0].slice(5), ["802-11-wireless.cloned-mac-address", ""]);
    assert.deepEqual(P.applyArgvs(p, Object.assign(P.formOf(p), { mac: "nope" })), []);
});

test("LIST_ARGV: saved Wi-Fi networks are read too, not only the connected one (audit 12 R4#8)", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-nm-"));
    fs.writeFileSync(path.join(dir, "nmcli"), `#!/bin/sh
case "$*" in
  "-t -f UUID,TYPE,ACTIVE connection show") printf '%s\\n' u-wired:802-3-ethernet:no u-home:802-11-wireless:yes u-cafe:802-11-wireless:no u-vpn:vpn:no;;
  "-t -f UUID,TYPE connection show") printf '%s\\n' u-wired:802-3-ethernet u-home:802-11-wireless u-cafe:802-11-wireless u-vpn:vpn;;
  *) for a in "$@"; do case "$a" in u-*) echo "$a";; esac; done;;
esac
`, { mode: 0o755 });
    const r = spawnSync(P.LIST_ARGV[0], P.LIST_ARGV.slice(1), { encoding: "utf8", env: Object.assign({}, process.env, { PATH: dir + ":" + process.env.PATH }) });
    fs.rmSync(dir, { recursive: true });
    assert.deepStrictEqual(r.stdout.trim().split("\n"), ["u-wired", "u-home", "u-cafe"]);
});

test("split: wired and connected profiles up front, saved Wi-Fi networks apart (audit 12 R4#8)", () => {
    const l = [{ uuid: "w", type: "ethernet", active: false }, { uuid: "a", type: "wifi", active: true }, { uuid: "b", type: "wifi", active: false }];
    const s = P.split(l);
    assert.deepStrictEqual([s.main.map(p => p.uuid), s.saved.map(p => p.uuid)], [["w", "a"], ["b"]]);
    assert.deepStrictEqual(P.split(undefined), { main: [], saved: [] });
});

test("applyArgvs: a saved Wi-Fi network is changed without connecting to it (audit 12 R4#8)", () => {
    const wifi = P.parse(SHOW)[1], form = P.formOf(wifi);
    form.metered = "yes";
    assert.strictEqual(wifi.active, false);
    assert.deepStrictEqual(P.applyArgvs(wifi, form), [["nmcli", "connection", "modify", "uuid", wifi.uuid, "connection.metered", "yes"]]);
});
