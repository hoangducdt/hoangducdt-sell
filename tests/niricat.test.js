const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");

test("niri-cat.sh: the config and its includes in niri's order; commented / missing / sell-* / cyclic includes skipped", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-nc-"));
    try {
        fs.mkdirSync(path.join(d, "cfg"));
        fs.writeFileSync(path.join(d, "config.kdl"), 'A\ninclude "./cfg/a.kdl"\n// include "stray.kdl"\ninclude "b.kdl"\ninclude "missing.kdl"\ninclude "sell-binds.kdl"\nZ');   // no trailing newline
        fs.writeFileSync(path.join(d, "cfg/a.kdl"), "IN-A\ninclude \"../b.kdl\"");
        fs.writeFileSync(path.join(d, "b.kdl"), "IN-B\ninclude \"config.kdl\"\n");
        fs.writeFileSync(path.join(d, "stray.kdl"), "STRAY\n");
        fs.writeFileSync(path.join(d, "sell-binds.kdl"), "SELL\n");
        const r = spawnSync("bash", [path.join(__dirname, "../scripts/niri-cat.sh"), d], { encoding: "utf8" });
        assert.equal(r.status, 0, r.stderr);
        const lines = r.stdout.split("\n").filter(l => /^[A-Z-]+$/.test(l));
        assert.deepEqual(lines, ["A", "IN-A", "IN-B", "Z"]);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("niri-cat.sh --files: each file once, in niri's order (6.53.1: where the user's binds live)", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-nc-"));
    try {
        fs.mkdirSync(path.join(d, "cfg"));
        fs.writeFileSync(path.join(d, "config.kdl"), 'include "./cfg/a.kdl"\ninclude "sell-binds.kdl"\ninclude "missing.kdl"\n');
        fs.writeFileSync(path.join(d, "cfg/a.kdl"), 'include "../config.kdl"\n');
        fs.writeFileSync(path.join(d, "sell-binds.kdl"), "SELL\n");
        const r = spawnSync("bash", [path.join(__dirname, "../scripts/niri-cat.sh"), "--files", d], { encoding: "utf8" });
        assert.equal(r.status, 0, r.stderr);
        assert.deepEqual(r.stdout.trim().split("\n").map(f => path.relative(d, f)), ["config.kdl", "cfg/a.kdl"]);
    } finally { fs.rmSync(d, { recursive: true }); }
});
