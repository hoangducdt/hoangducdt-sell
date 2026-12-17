const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const D = require("../lib/vpnextra.js");

test("DNS_PRESETS: auto first, the public resolvers with v4 + v6 servers", () => {
    assert.equal(D.DNS_PRESETS[0].id, "auto");
    assert.equal(D.DNS_PRESETS[0].servers, "");
    for (const id of ["cloudflare", "google", "quad9"]) {
        const p = D.DNS_PRESETS.find(x => x.id === id);
        assert.ok(p && p.label && p.servers.includes(".") && p.servers.includes(":"), id);
    }
});

test("serversOf: a preset's, the custom text for custom, null for junk", () => {
    assert.equal(D.dnsServersOf("auto", ""), "");
    assert.match(D.dnsServersOf("cloudflare", ""), /1\.1\.1\.1/);
    assert.equal(D.dnsServersOf("custom", " 10.0.0.1, 10.0.0.2 "), "10.0.0.1, 10.0.0.2");
    assert.equal(D.dnsServersOf("custom", ""), null);
    assert.equal(D.dnsServersOf("custom", "not-an-ip"), null);
    assert.equal(D.dnsServersOf("nope", ""), null);
});

test("current: which choice the connection's servers are (order and spacing don't matter)", () => {
    assert.equal(D.dnsCurrent("", ""), "auto");
    assert.equal(D.dnsCurrent("1.0.0.1, 1.1.1.1, 2606:4700:4700::1111, 2606:4700:4700::1001", ""), "cloudflare");
    assert.equal(D.dnsCurrent("8.8.8.8,8.8.4.4,2001:4860:4860::8888,2001:4860:4860::8844", ""), "google");
    assert.equal(D.dnsCurrent("10.0.0.1", "10.0.0.1"), "custom");
    assert.equal(D.dnsCurrent("10.0.0.9", "10.0.0.1"), "other");
});

test("applyArgv / showArgv: by device name, through sh with the values as arguments", () => {
    const a = D.dnsApplyArgv("wlan0", "1.1.1.1, 2606:4700:4700::1111");
    assert.deepEqual(a.slice(0, 2), ["sh", "-c"]);
    assert.equal(a[3], "sh");
    assert.equal(a[4], "wlan0");
    assert.deepEqual(a.slice(5, 9), ["ipv4.dns", "1.1.1.1", "ipv4.ignore-auto-dns", "yes"]);
    assert.ok(a.includes("ipv6.dns") && a.includes("2606:4700:4700::1111"));
    const auto = D.dnsApplyArgv("eth0", "");
    assert.deepEqual(auto.slice(5, 9), ["ipv4.dns", "", "ipv4.ignore-auto-dns", "no"]);
    assert.equal(D.dnsApplyArgv("bad dev;rm", "1.1.1.1"), null);
    assert.equal(D.dnsApplyArgv("-x", "1.1.1.1"), null);
    assert.equal(D.dnsApplyArgv("wlan0", "junk"), null);
    const s = D.dnsDevShowArgv("wlan0");
    assert.deepEqual([s[0], s[1], s[4]], ["sh", "-c", "wlan0"]);
    assert.equal(D.dnsDevShowArgv(""), null);
});

test("applyArgv runs: the active profile's uuid, modify, then reapply (nmcli faked)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dnsswitch-"));
    const log = path.join(dir, "log");
    fs.writeFileSync(path.join(dir, "nmcli"), '#!/bin/sh\necho "$*" >> "' + log + '"\n[ "$1" = "-g" ] && echo 11111111-2222-3333-4444-555555555555\nexit 0\n', { mode: 0o755 });
    const a = D.dnsApplyArgv("wlan0", "9.9.9.9");
    execFileSync(a[0], a.slice(1), { env: Object.assign({}, process.env, { PATH: dir + ":" + process.env.PATH }) });
    const lines = fs.readFileSync(log, "utf8").trim().split("\n");
    assert.equal(lines[0], "-g GENERAL.CON-UUID device show wlan0");
    assert.match(lines[1], /^connection modify uuid 11111111-2222-3333-4444-555555555555 ipv4\.dns 9\.9\.9\.9 ipv4\.ignore-auto-dns yes/);
    assert.equal(lines[2], "device reapply wlan0");
    fs.rmSync(dir, { recursive: true, force: true });
});
