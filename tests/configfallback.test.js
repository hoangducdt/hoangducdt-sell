const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { DEFAULTS } = require("../lib/defaults.js");

// 4.7 LOW (giám sát C): a Config.get fallback that disagrees with DEFAULTS reads as the default to
// whoever edits the code, and is what shows while config.json is missing a merged key.
function qmlFiles(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "node_modules" || e.name === "tests") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) qmlFiles(p, out);
    else if (e.name.endsWith(".qml")) out.push(p);
  }
  return out;
}
function lookup(obj, key) {
  let o = obj;
  for (const k of key.split(".")) { if (o === null || typeof o !== "object" || !(k in o)) return undefined; o = o[k]; }
  return o;
}

test("Config.get fallbacks (simple literals) match DEFAULTS", () => {
  const root = path.join(__dirname, "..");
  const bad = [];
  const re = /Config\.get\(\s*"([\w.]+)"\s*,\s*(-?\d+(?:\.\d+)?|true|false|"[^"]*")\s*\)/g;
  for (const f of qmlFiles(root, [])) {
    const src = fs.readFileSync(f, "utf8");
    for (const m of src.matchAll(re)) {
      const def = lookup(DEFAULTS, m[1]);
      if (def === undefined || (def !== null && typeof def === "object")) continue;
      const fb = JSON.parse(m[2]);
      if (fb !== def) bad.push(path.relative(root, f) + ": " + m[1] + " fallback " + m[2] + " ≠ " + JSON.stringify(def));
    }
    // Config.forScreen("dock", name, "iconSize", 36): a per-screen value over dock.iconSize
    const re2 = /Config\.forScreen\(\s*"(\w+)"\s*,[^,()]*(?:\([^()]*\))?[^,()]*,\s*"([\w.]+)"\s*,\s*(-?\d+(?:\.\d+)?|true|false|"[^"]*")\s*\)/g;
    for (const m of src.matchAll(re2)) {
      const key = m[1] + "." + m[2], def = lookup(DEFAULTS, key);
      if (def === undefined || (def !== null && typeof def === "object")) continue;
      if (JSON.parse(m[3]) !== def) bad.push(path.relative(root, f) + ": " + key + " fallback " + m[3] + " ≠ " + JSON.stringify(def));
    }
  }
  assert.deepEqual(bad, []);
});
