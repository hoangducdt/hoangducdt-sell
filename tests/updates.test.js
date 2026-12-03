const test = require("node:test");
const assert = require("node:assert/strict");
const U = require("../lib/updates.js");

const OUT = `@helper paru
@repo
linux 6.18.1-1 -> 6.18.2-1
mesa 1:25.3.0-1 -> 1:25.3.1-1
@code 0
@aur
quickshell 0.3.2-1 -> 0.3.3-1
@aurcode 0
`;

test("parse: repo and AUR lines, helper, counts", () => {
    const r = U.parse(OUT);
    assert.equal(r.ok, true);
    assert.equal(r.helper, "paru");
    assert.deepEqual(r.repo.map(p => p.name), ["linux", "mesa"]);
    assert.deepEqual(r.repo[1], { name: "mesa", from: "1:25.3.0-1", to: "1:25.3.1-1" });
    assert.deepEqual(r.aur.map(p => p.name), ["quickshell"]);
    assert.equal(r.count, 3);
});

test("parse: checkupdates exit 2 = nothing to update (not an error); no AUR helper", () => {
    const r = U.parse("@helper \n@repo\n@code 2\n");
    assert.equal(r.ok, true);
    assert.equal(r.count, 0);
    assert.equal(r.helper, "");
});

test("parse: checkupdates exit 1 (no network, db lock) is an error; a failing AUR query only drops the AUR part", () => {
    assert.equal(U.parse("@helper \n@repo\n@code 1\n").ok, false);
    const r = U.parse("@helper yay\n@repo\nfoo 1-1 -> 2-1\n@code 0\n@aur\n@aurcode 1\n");
    assert.equal(r.ok, true);
    assert.equal(r.count, 1);
    assert.equal(r.aurOk, false);
});

test("parse: junk lines (warnings) are not packages", () => {
    const r = U.parse("@helper \n@repo\n==> WARNING: something\nfoo 1-1 -> 2-1\n@code 0\n");
    assert.deepEqual(r.repo.map(p => p.name), ["foo"]);
});

test("upgradeArgv: the AUR helper when there is one, else sudo pacman; no shell text", () => {
    assert.deepEqual(U.upgradeArgv("paru"), ["paru", "-Syu"]);
    assert.deepEqual(U.upgradeArgv("yay"), ["yay", "-Syu"]);
    assert.deepEqual(U.upgradeArgv(""), ["sudo", "pacman", "-Syu"]);
    assert.deepEqual(U.upgradeArgv("rm -rf /"), ["sudo", "pacman", "-Syu"]);
});

test("due: first check after the start delay, then every interval; a forced check (panel opened) after 30 min", () => {
    const H = 3600e3;
    assert.equal(U.due(0, 10 * H, 6 * H, false), true);       // never checked
    assert.equal(U.due(10 * H, 11 * H, 6 * H, false), false);
    assert.equal(U.due(10 * H, 16 * H, 6 * H, false), true);
    assert.equal(U.due(10 * H, 10 * H + 20 * 60e3, 6 * H, true), false);
    assert.equal(U.due(10 * H, 10 * H + 31 * 60e3, 6 * H, true), true);
});
