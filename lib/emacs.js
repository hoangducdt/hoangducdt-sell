// 6.106: Emacs / readline editing keys in the shell's text fields (services/EmacsKeys.qml):
// Ctrl+A / Ctrl+E start / end of line (Ctrl+A already at the start: select all, so Ctrl+A Ctrl+A still does), Ctrl+U / Ctrl+K kill to the start / end of line, Ctrl+W kill the
// word before the cursor, Ctrl+Y yank the last kill. Line-wise in multi-line fields.
// Plain functions (no .pragma): also loaded by node for the tests.

const KEYS = { 0x41: "a", 0x45: "e", 0x55: "u", 0x4b: "k", 0x57: "w", 0x59: "y" };
const CTRL = 0x04000000, MODS = 0x02000000 | 0x04000000 | 0x08000000 | 0x10000000;   // Shift Ctrl Alt Meta

// the key's letter when it is Ctrl + one of ours (no other modifier) and not in skip, else ""
function keyOf(key, modifiers, skip) {
    if ((modifiers & MODS) !== CTRL) return "";
    const k = KEYS[key] || "";
    return k && !(Array.isArray(skip) && skip.indexOf(k) >= 0) ? k : "";
}

// → { cursor, remove: [a, b] | undefined, insert: [pos, text] | undefined, killed: text | undefined } or null
function edit(text, cursor, key, ring) {
    const t = String(text || ""), c = Math.max(0, Math.min(t.length, Number(cursor) || 0));
    const ls = t.lastIndexOf("\n", c - 1) + 1, le0 = t.indexOf("\n", c), le = le0 < 0 ? t.length : le0;
    const kill = (a, b) => a < b ? { cursor: a, remove: [a, b], killed: t.slice(a, b) } : null;
    if (key === "a") return c === ls ? { selectAll: true } : { cursor: ls };   // already there: select all
    if (key === "e") return { cursor: le };
    if (key === "u") return kill(ls, c);
    if (key === "k") return c === le && c < t.length ? kill(c, c + 1) : kill(c, le);   // at a line end: the newline
    if (key === "w") {
        let i = c;
        while (i > 0 && /\s/.test(t.charAt(i - 1))) i--;
        while (i > 0 && !/\s/.test(t.charAt(i - 1))) i--;
        return kill(i, c);
    }
    if (key === "y") return ring ? { cursor: c + String(ring).length, insert: [c, String(ring)] } : null;
    return null;
}

if (typeof module !== "undefined") module.exports = { keyOf, edit };
