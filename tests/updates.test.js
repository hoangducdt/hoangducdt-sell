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
    assert.deepEqual(r.aur, []);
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

// audit 4 R1#M1: updates.intervalHours ≥ 597 put the Timer's interval past INT_MAX — Qt then fired it
// every millisecond (10 221 warnings a minute); junk values must not either (lib/period.js, used by
// Updates, Weather and the wallpaper rotation)
test("periodMs: a config period → a Timer interval Qt accepts, junk → the default", () => {
    const { periodMs } = require("../lib/period.js");
    const H = 3600e3;
    assert.equal(periodMs(6, H, 6, 1, 168), 6 * H);
    assert.equal(periodMs(0.2, H, 6, 1, 168), H);
    assert.equal(periodMs(10000, H, 6, 1, 168), 168 * H);
    for (const v of [undefined, null, "x", NaN]) assert.equal(periodMs(v, H, 6, 1, 168), 6 * H, String(v));
    assert.ok(periodMs(1e12, 60000, 30, 1, 10080) < 2 ** 31);
    const fs = require("node:fs"), path = require("node:path");
    for (const f of ["services/Updates.qml", "services/Weather.qml", "services/Wallpaper.qml"])
        assert.match(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), /P\.periodMs\(/, f);
});

// audit 5 R2#10: the Update button ran `paru -Syu` — with the installer's AUR_REVIEW=yes (review every
// PKGBUILD before it is built) a SkipReview in paru.conf would build AUR updates unread
test("AUR_REVIEW=yes in the installer's options: the upgrade forces paru's PKGBUILD review (audit 5 R2#10)", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    assert.equal(U.parse(OUT).review, false);
    assert.equal(U.parse(OUT + "@review\n").review, true);
    assert.deepEqual(U.upgradeArgv("paru", true), ["paru", "-Syu", "--review"]);
    assert.deepEqual(U.upgradeArgv("paru", false), ["paru", "-Syu"]);
    assert.deepEqual(U.upgradeArgv("", true), ["sudo", "pacman", "-Syu"]);
    // CHECK prints @review from the options file the installer writes
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "upd-"));
    try {
        fs.mkdirSync(path.join(d, "hoangducdt-dot"));
        const run = () => spawnSync("sh", ["-c", U.CHECK], { encoding: "utf8", env: { PATH: "/usr/bin:/bin", XDG_STATE_HOME: d } }).stdout;
        fs.writeFileSync(path.join(d, "hoangducdt-dot/options.env"), "LTS_KERNEL=no\nAUR_REVIEW=no\n");
        assert.doesNotMatch(run(), /@review/);
        fs.writeFileSync(path.join(d, "hoangducdt-dot/options.env"), "LTS_KERNEL=no\nAUR_REVIEW=yes\n");
        assert.match(run(), /^@review$/m);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
