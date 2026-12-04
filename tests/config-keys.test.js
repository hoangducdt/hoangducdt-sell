const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const { DEFAULTS } = require("../lib/defaults.js");
const root = path.join(__dirname, "..");

// audit 3 R4#5: every setting read with Config.get("a.b", fallback) / Config.forScreen("a", s, "b",
// fallback) has its default in lib/defaults.js, and the fallback written at the read site is that
// same value (no second, drifting default).
function qmlFiles(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) return ["node_modules", ".git", "temp", "tests", "docs", "sddm"].includes(e.name) ? [] : qmlFiles(p);
        return e.name.endsWith(".qml") ? [p] : [];
    });
}
// the argument list after "(" at i, split at top-level commas
function args(src, i) {
    const out = []; let depth = 0, cur = "", q = null;
    for (; i < src.length; i++) {
        const c = src[i];
        if (q) { cur += c; if (c === "\\") { cur += src[++i]; continue; } if (c === q) q = null; continue; }
        if (c === '"' || c === "'" || c === "`") { q = c; cur += c; continue; }
        if ("([{".includes(c)) depth++;
        if (")]}".includes(c)) { if (depth === 0) { out.push(cur.trim()); return out; } depth--; }
        if (c === "," && depth === 0) { out.push(cur.trim()); cur = ""; continue; }
        cur += c;
    }
    return out;
}
const lit = s => { if (!/^("[^"]*"|'[^']*'|-?[\d.]+|true|false|null|\[[^()]*\]|\{[^()]*\}|\(\{[^()]*\}\))$/.test(s)) return undefined; try { return Function("return (" + s + ")")(); } catch (e) { return undefined; } };
const str = s => /^"[^"]*"$/.test(s) ? s.slice(1, -1) : null;
function getPath(o, p) { for (const k of p.split(".")) { if (o === null || typeof o !== "object" || !(k in o)) return undefined; o = o[k]; } return o; }

function scan() {
    const reads = [];
    for (const f of qmlFiles(root)) {
        const src = fs.readFileSync(f, "utf8"), rel = path.relative(root, f);
        for (const m of src.matchAll(/Config\.(get|forScreen)\(/g)) {
            const a = args(src, m.index + m[0].length);
            let key, fb;
            if (m[1] === "get") { key = str(a[0]); fb = a[1]; }
            else { const s = str(a[0]), k = str(a[2]); key = s && k ? s + "." + k : null; fb = a[3]; }
            if (!key) continue;   // built at run time
            reads.push({ file: rel, key, fb, line: src.slice(0, m.index).split("\n").length });
        }
        // Settings' per-screen rows: ScreenScope { id: x; section: "dock" } … x.get("iconSize", 36)
        for (const sc of src.matchAll(/ScreenScope \{ id: (\w+); section: "(\w+)"/g))
            for (const m of src.matchAll(new RegExp("\\b" + sc[1] + "\\.get\\(", "g"))) {
                const a = args(src, m.index + m[0].length), k = str(a[0]);
                if (k) reads.push({ file: rel, key: sc[2] + "." + k, fb: a[1], line: src.slice(0, m.index).split("\n").length });
            }
    }
    return reads;
}
module.exports = { scan };

// unset means something of its own here — a default would change what the shell does
const UNSET_MEANS = {
    "desktop.widgets": "null = the default widget layout",
    "niri": "the niri pages write config files only once the user has niri settings at all",
    "niri.input": "(same)", "niri.layout": "(same)",
    "time.hour12": "unset: taken from the older bar.clock.format"
};

test("every Config.get / forScreen key has its default in lib/defaults.js, and the fallback at the read site equals it (audit 3 R4#5)", () => {
    const missing = [], drift = [];
    for (const r of scan()) {
        if (r.key in UNSET_MEANS) { assert.equal(getPath(DEFAULTS, r.key), undefined, r.key + ": " + UNSET_MEANS[r.key]); continue; }
        const d = getPath(DEFAULTS, r.key);
        if (d === undefined) { missing.push(`${r.file}:${r.line} ${r.key} (${r.fb})`); continue; }
        if (r.fb === undefined) continue;
        const v = lit(r.fb);
        // an empty list / object where the default is one only guards the code reading it (getPath
        // never falls back for a key the defaults have): not a second default
        const empty = Array.isArray(v) ? Array.isArray(d) && !v.length : v && typeof v === "object" && d && typeof d === "object" && !Array.isArray(d) && !Object.keys(v).length;
        if (v !== undefined && !empty && JSON.stringify(v) !== JSON.stringify(d)) drift.push(`${r.file}:${r.line} ${r.key}: ${r.fb} ≠ ${JSON.stringify(d)}`);
    }
    assert.deepEqual(missing, [], "not in DEFAULTS:\n" + missing.join("\n"));
    assert.deepEqual(drift, [], "fallback differs from DEFAULTS:\n" + drift.join("\n"));
});

// keys some part of the shell writes (a Settings row, a toggle in a panel, a dock menu…)
function written() {
    const out = new Set();
    for (const f of qmlFiles(root)) {
        const src = fs.readFileSync(f, "utf8");
        for (const m of src.matchAll(/Config\.set\("([\w.]+)"/g)) out.add(m[1]);
        for (const m of src.matchAll(/Config\.setForScreen\("(\w+)", [^,]+, "([\w.]+)"/g)) out.add(m[1] + "." + m[2]);
        for (const sc of src.matchAll(/ScreenScope \{ id: (\w+); section: "(\w+)"/g))
            for (const m of src.matchAll(new RegExp("\\b" + sc[1] + "\\.put\\(\"([\\w.]+)\"", "g"))) out.add(sc[2] + "." + m[1]);
    }
    return out;
}

test("a setting nothing in the shell writes is explained where its default is (lib/defaults.js comment) (audit 3 R4#4)", () => {
    const w = written();
    const defs = fs.readFileSync(path.join(root, "lib/defaults.js"), "utf8").split("\n");
    const bare = [];
    for (const key of [...new Set(scan().map(r => r.key))]) {
        const d = getPath(DEFAULTS, key);
        if (d === undefined || (d && typeof d === "object" && !Array.isArray(d))) continue;   // (a whole section)
        if ([...w].some(k => k === key || k.startsWith(key + ".") || key.startsWith(k + "."))) continue;
        const leaf = key.split(".").pop();
        const line = defs.find(l => new RegExp(`\\b${leaf}:`).test(l));
        if (!line || !line.includes("//")) bare.push(key);
    }
    assert.deepEqual(bare, [], "nothing writes it and no comment in lib/defaults.js:\n" + bare.join("\n"));
});
