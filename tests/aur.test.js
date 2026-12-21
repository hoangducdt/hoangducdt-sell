const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const root = path.join(__dirname, "..");

test("aur: packaging/aur/PKGBUILD and .SRCINFO match packages/*.txt (node scripts/gen-aur.js)", () => {
    const r = spawnSync("node", [path.join(root, "scripts/gen-aur.js"), "--check"], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
});

test("aur: depends = required.txt, optdepends from optional.txt with their group, nothing twice", () => {
    const { req, opt } = require("../scripts/gen-aur.js");
    assert.ok(req.includes("quickshell") && req.includes("niri"));
    const o = new Map(opt);
    assert.match(o.get("sddm"), /SDDM/);
    assert.ok(!opt.some(([p]) => req.includes(p)), "a required package is not optional too");
    assert.equal(new Set(opt.map(([p]) => p)).size, opt.length);
});

test("aur: the package leaves the repo's tooling out and ships what the shell runs from", () => {
    const { files } = require("../scripts/gen-aur.js");
    const skip = /case "\$\{f\}" in ([^)]*)\)/.exec(files.PKGBUILD)[1].split("|");
    for (const d of ["docs", "tests", "dev", ".git", ".github"]) assert.ok(skip.includes(d), d);
    for (const d of ["shell.qml", "modules", "lib", "services", "scripts", "assets", "sddm", "config", "LICENSE"]) assert.ok(!skip.includes(d), d);
});

test("PKGBUILD: a package outside Arch's repos is an optdepends, not a depends (audit 5 R3#8)", () => {
    const p = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "packaging/aur/PKGBUILD"), "utf8");
    const dep = /depends=\(\n([\s\S]*?)\n\)/.exec(p)[1], opt = /optdepends=\(\n([\s\S]*?)\n\)/.exec(p)[1];
    assert.doesNotMatch(dep, /'mpvpaper'/);
    assert.match(opt, /'mpvpaper: /);
});

test("packages: the file search's and the fingerprints' programs are optional groups (audit 7 R4#F3)", () => {
    const { opt } = require("../scripts/gen-aur.js");
    const o = new Map(opt);
    for (const p of ["plocate", "fd", "fprintd", "python-gobject"]) assert.ok(o.has(p), p);
});
