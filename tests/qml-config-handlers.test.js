const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
function qmlFiles(d) {
    const out = [];
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) out.push(...qmlFiles(p)); else if (e.name.endsWith(".qml")) out.push(p);
    }
    return out;
}
function fnBody(src, name) {
    const m = new RegExp("function\\s+" + name + "\\s*\\([^)]*\\)[^{]*\\{").exec(src);
    if (!m) return "";
    let i = m.index + m[0].length, d = 1;
    const a = i;
    while (d && i < src.length) { if (src[i] === "{") d++; else if (src[i] === "}") d--; i++; }
    return src.slice(a, i - 1);
}
function reachesSet(src, code, depth, seen) {
    if (/Qt\.callLater/.test(code)) return false;
    if (/\bConfig\.set\(/.test(code)) return true;
    if (depth === 0) return false;
    for (const m of code.matchAll(/(?:\broot\.|^|[^.\w])(\w+)\(/g)) {
        const name = m[1];
        if (seen.has(name)) continue;
        seen.add(name);
        const b = fnBody(src, name);
        if (b && reachesSet(src, b, depth - 1, seen)) return true;
    }
    return false;
}

test("no on…Changed handler of a Config-derived property calls Config.set synchronously", () => {
    const bad = [];
    for (const f of ["services", "modules", "components", "config"].flatMap(d => fs.existsSync(path.join(ROOT, d)) ? qmlFiles(path.join(ROOT, d)) : [])) {
        const src = fs.readFileSync(f, "utf8");
        const derived = new Set();
        const props = [...src.matchAll(/^\s*(?:readonly\s+)?property\s+[\w<>]+\s+(\w+)\s*:\s*(.+)$/gm)].map(m => [m[1], m[2]]);
        let grew = true;
        while (grew) {
            grew = false;
            for (const [name, expr] of props) {
                if (derived.has(name)) continue;
                if (/\bConfig\.(?:get|forScreen|data)\b/.test(expr) || [...derived].some(d => new RegExp("\\b" + d + "\\b").test(expr))) { derived.add(name); grew = true; }
            }
        }
        for (const m of src.matchAll(/^\s*on(\w)(\w*)Changed\s*:\s*(.+)$/gm)) {
            const prop = m[1].toLowerCase() + m[2];
            if (!derived.has(prop)) continue;
            let code = m[3];
            if (/^\{/.test(code.trim())) {
                let i = m.index + m[0].indexOf(m[3]) + 1, d = 1;
                while (d && i < src.length) { if (src[i] === "{") d++; else if (src[i] === "}") d--; i++; }
                code = src.slice(m.index + m[0].indexOf(m[3]), i);
            }
            if (reachesSet(src, code, 3, new Set())) bad.push(path.relative(ROOT, f) + ":" + src.slice(0, m.index).split("\n").length + " on" + m[1] + m[2] + "Changed");
        }
    }
    assert.deepEqual(bad, []);
});
