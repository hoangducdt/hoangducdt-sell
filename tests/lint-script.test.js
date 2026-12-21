"use strict";
// scripts/lint.sh: without qmllint it said "qmllint: OK" (exit 0) — the error went to a grep that
// filtered it out, so the CI step checked nothing on a machine without qt6-declarative (audit 7 R1#H1).
const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const lint = path.join(__dirname, "../scripts/lint.sh");

test("no qmllint: lint.sh fails and says why, never OK (audit 7 R1#H1)", () => {
    const r = spawnSync("bash", [lint], { encoding: "utf8", env: Object.assign({}, process.env, { QMLLINT: "/nonexistent/qmllint" }) });
    assert.notEqual(r.status, 0, r.stdout);
    assert.doesNotMatch(r.stdout, /OK/);
    assert.match(r.stderr, /qmllint/);
});

test("qmllint itself failing (not a finding) fails lint.sh (audit 7 R1#H1)", () => {
    const r = spawnSync("bash", [lint], { encoding: "utf8", env: Object.assign({}, process.env, { QMLLINT: "/bin/false" }) });
    assert.notEqual(r.status, 0, r.stdout);
    assert.doesNotMatch(r.stdout, /OK/);
});

test("audit 6.160.8 R3-M4: no room for a temporary file (read-only) fails closed, never a false OK", () => {
    const fs = require("node:fs"), os = require("node:os");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "lint-"));
    try {
        const q = path.join(d, "qmllint");
        // a finding of a kind that is not filtered out, and exit 1 (xargs then says 123)
        fs.writeFileSync(q, "#!/bin/sh\n" +
            // (large, as qmllint's is on the whole tree: bash writes such a here-string to a temporary file)
            "i=0; while [ $i -lt 3000 ]; do echo 'Warning: b.qml:1:1: Unknown import QtQuick.Something [import]'; i=$((i+1)); done\n" +
            "echo 'Warning: a.qml:1:1: Unused import [unused-imports]'\nexit 1\n", { mode: 0o755 });
        const r = spawnSync("bash", [lint], { encoding: "utf8",
            env: Object.assign({}, process.env, { QMLLINT: q, TMPDIR: path.join(d, "nowhere") }) });
        assert.notEqual(r.status, 0, r.stdout);
        assert.doesNotMatch(r.stdout, /OK/);
    } finally { fs.rmSync(d, { recursive: true }); }
});
