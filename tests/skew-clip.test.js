const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const files = execSync("git ls-files '*.qml'", { cwd: root, encoding: "utf8" }).trim().split("\n").filter(f => f && !f.startsWith("tests/"));

const blocks = src => require("./lib/qmlblocks.js").blocks(src);

test("no item both clips and is sheared / rotated (stencil clip: jagged edges)", () => {
    const bad = [];
    for (const f of files) {
        const src = fs.readFileSync(path.join(root, f), "utf8");
        for (const b of blocks(src)) {
            b.own = b.own.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
            if (!/\bclip\s*:\s*true\b/.test(b.own)) continue;
            const shear = /\btransform\s*:\s*Matrix4x4\b/.test(b.own);
            const rot = /\b(rotation\s*:\s*(?!0\b)|transform\s*:\s*Rotation\b)/.test(b.own);
            if (shear || rot) bad.push(f + ":" + b.line);
        }
    }
    assert.deepEqual(bad, []);
});
