// audit 6 R2#L4: making intel-rapl energy_uj world-readable (udev RUN chmod / MODE) reopens
// CVE-2020-8694 (power side channel). The shell only reads it when the kernel allows (the CPU power
// tile hides otherwise, docs/5.72) — nothing in the repo may loosen its permission.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.join(__dirname, "..");
test("no file in the repo loosens energy_uj's permission (CVE-2020-8694)", () => {
    const files = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" }).split("\n")
        .filter(f => f && !/\.md$/.test(f) && f !== "tests/powercap-perm.test.js");
    const bad = [];
    for (const f of files) {
        let s;
        try { s = fs.readFileSync(path.join(root, f), "utf8"); } catch (e) { continue; }
        for (const line of s.split("\n"))
            if (/energy_uj/.test(line) && /chmod|MODE\s*:?=|setfacl|chown/.test(line)) bad.push(f + ": " + line.trim());
        if (/powercap/.test(s) && /RUN\+?=.*chmod|MODE\s*:?=\s*"0?6?[0-7][4-7]/.test(s) && /SUBSYSTEM/.test(s)) bad.push(f + ": a powercap udev rule");
    }
    assert.deepEqual(bad, []);
});
