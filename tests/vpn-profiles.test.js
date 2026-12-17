// 6.27: VPN profiles: bring one up / down, import a WireGuard .conf or OpenVPN .ovpn, delete.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { execFileSync } = require("node:child_process");
const Nm = require("../lib/nmcli.js");

const U = "0b6e1d3c-1111-4a2b-9c3d-000000000001";

test("up / down / delete by uuid; odd uuids refused", () => {
    assert.deepEqual(Nm.vpnUpArgv(U), ["nmcli", "-w", "30", "connection", "up", "uuid", U]);
    assert.deepEqual(Nm.vpnDownArgv(U), ["nmcli", "connection", "down", "uuid", U]);
    assert.deepEqual(Nm.vpnDeleteArgv(U), ["nmcli", "connection", "delete", "uuid", U]);
    for (const bad of ["", "-x", "a b", "../x"]) {
        assert.equal(Nm.vpnUpArgv(bad), null, bad);
        assert.equal(Nm.vpnDeleteArgv(bad), null, bad);
    }
});

test("vpnKind: .conf → wireguard, .ovpn → openvpn, else nothing", () => {
    assert.equal(Nm.vpnKind("/home/u/Downloads/office.conf"), "wireguard");
    assert.equal(Nm.vpnKind("/x/Work VPN.OVPN"), "openvpn");
    assert.equal(Nm.vpnKind("/x/a.txt"), "");
    assert.equal(Nm.vpnKind("rel/a.conf"), "");
});

test("wgName: NetworkManager names the WireGuard interface after the file: ≤ 15 safe characters", () => {
    assert.equal(Nm.wgName("/d/office.conf"), "office");
    assert.equal(Nm.wgName("/d/Mullvad Sweden Stockholm se-sto-wg-001.conf"), "Mullvad_Sweden_");
    assert.equal(Nm.wgName("/d/Việt.conf"), "Vi_t");
    assert.equal(Nm.wgName("/d/.conf"), "wg0");
});

test("vpnImportArgv: WireGuard from a copy under a safe name, OpenVPN in place; refuses relative paths and unknown kinds", () => {
    assert.equal(Nm.vpnImportArgv("a.conf"), null);
    assert.equal(Nm.vpnImportArgv("/a/b.txt"), null);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vpnimp-"));
    const bin = path.join(dir, "bin");
    fs.mkdirSync(bin);
    // fake nmcli: logs its arguments and the copied file's content
    fs.writeFileSync(path.join(bin, "nmcli"), '#!/bin/sh\necho "$*" >> "$(dirname "$0")/log"\nfor a; do f=$a; done\ncat "$f" >> "$(dirname "$0")/log"\n', { mode: 0o755 });
    const src = path.join(dir, "My Office VPN (home).conf");
    fs.writeFileSync(src, "[Interface]\nPrivateKey=x\n");
    const argv = Nm.vpnImportArgv(src);
    execFileSync(argv[0], argv.slice(1), { env: { PATH: bin + ":/usr/bin:/bin", TMPDIR: dir } });
    const log = fs.readFileSync(path.join(bin, "log"), "utf8").split("\n");
    assert.match(log[0], /^connection import type wireguard file \S+\/My_Office_VPN__.conf$/);
    assert.equal(log[1], "[Interface]");
    const ov = path.join(dir, "work.ovpn");
    fs.writeFileSync(ov, "client\n");
    const a2 = Nm.vpnImportArgv(ov);
    execFileSync(a2[0], a2.slice(1), { env: { PATH: bin + ":/usr/bin:/bin", TMPDIR: dir } });
    // (an .ovpn is imported where it is: it may name its certificates relative to its folder)
    assert.ok(fs.readFileSync(path.join(bin, "log"), "utf8").endsWith("connection import type openvpn file " + ov + "\nclient\n"));
    // the temp copies are gone
    assert.deepEqual(fs.readdirSync(dir).sort(), ["My Office VPN (home).conf", "bin", "work.ovpn"]);
    fs.rmSync(dir, { recursive: true });
});
