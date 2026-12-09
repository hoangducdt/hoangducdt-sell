// A sheared / rotated item with `clip: true` is cut by the stencil buffer: all or nothing per pixel,
// so its slanted edges come out as stairs (the wallpaper picker's parallelogram cards, 5.71). Cut a
// non-rectangular shape with components/SkewClip.qml (curve renderer, antialiased) instead.
// (Antialiasing itself can't be measured here — offscreen rendering has none; on a real session:
// dev/aa-measure.sh.)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const files = execSync("git ls-files '*.qml'", { cwd: root, encoding: "utf8" }).trim().split("\n").filter(f => f && !f.startsWith("tests/"));

// the body of each `X {` block (braces matched, strings skipped), with its own direct lines only
function blocks(src) {
    const out = [];
    const re = /\b[A-Z]\w*\s*\{/g;
    let m;
    while ((m = re.exec(src))) {
        let i = m.index + m[0].length, d = 1, q = null, own = "", depth1 = true;
        for (; i < src.length && d; i++) {
            const c = src[i];
            if (q) { if (c === "\\") { i++; continue; } if (c === q) q = null; if (d === 1) own += c; continue; }
            if (c === '"' || c === "'") { q = c; if (d === 1) own += c; continue; }
            if (c === "{") d++;
            else if (c === "}") d--;
            if (d === 1 && c !== "}") own += c;
        }
        out.push({ line: src.slice(0, m.index).split("\n").length, own });
    }
    return out;
}

test("no item both clips and is sheared / rotated (stencil clip: jagged edges)", () => {
    const bad = [];
    for (const f of files) {
        // (comments out: an apostrophe in one would open a "string")
        const src = fs.readFileSync(path.join(root, f), "utf8").replace(/(^|[^:"])\/\/.*$/gm, "$1");
        for (const b of blocks(src)) {
            if (!/\bclip\s*:\s*true\b/.test(b.own)) continue;
            const shear = /\btransform\s*:\s*Matrix4x4\b/.test(b.own);   // (its matrix is in a nested block)
            const rot = /\b(rotation\s*:\s*(?!0\b)|transform\s*:\s*Rotation\b)/.test(b.own);
            if (shear || rot) bad.push(f + ":" + b.line);
        }
    }
    assert.deepEqual(bad, []);
});
