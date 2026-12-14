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
