// 6.46: the bar's look chip (module "theme"). Click: light / dark; scroll: through a quick list of
// colour palettes and saved presets — bar.theme.items: ["palette:<name>", "preset:<file name>"],
// empty = every built-in palette; right click: Settings → Appearance.

// → [{ kind: "palette", id } | { kind: "preset", id, file, name }]: only entries that still exist
function items(cfg, palettes, presets) {
    const pal = Array.isArray(palettes) ? palettes : [], pre = Array.isArray(presets) ? presets : [];
    const out = [], seen = {};
    for (const x of Array.isArray(cfg) ? cfg : []) {
        const m = /^(palette|preset):(.+)$/.exec(String(x));
        if (!m || seen[x]) continue;
        if (m[1] === "palette" && pal.indexOf(m[2]) >= 0) out.push({ kind: "palette", id: m[2] });
        else if (m[1] === "preset") {
            const p = pre.find(q => q && String(q.file).split("/").pop() === m[2]);
            if (!p) continue;
            out.push({ kind: "preset", id: m[2], file: p.file, name: p.name });
        } else continue;
        seen[x] = true;
    }
    return out.length || (Array.isArray(cfg) && cfg.length) ? out : pal.map(id => ({ kind: "palette", id }));
}
function key(it) { return it.kind + ":" + it.id; }
// which entry is in use: the palette (colour source "preset") or the saved preset applied last
function current(list, appearance, lastPreset) {
    const a = appearance || {};
    return list.findIndex(it => it.kind === "palette" ? a.colorSource === "preset" && a.preset === it.id : lastPreset && it.id === lastPreset);
}
function step(n, idx, dir) {
    if (n <= 0) return -1;
    if (idx < 0) return dir > 0 ? 0 : n - 1;
    return ((idx + dir) % n + n) % n;
}
function toggleMode(m) { return m === "light" ? "dark" : "light"; }

if (typeof module !== "undefined") module.exports = { items, key, current, step, toggleMode };
