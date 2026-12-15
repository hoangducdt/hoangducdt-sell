// Colour templates of your own (5.83): any app's theme file made from the shell's colours, like the
// built-in kitty / GTK / Qt / niri exports. A template is a text file in ~/.config/hoangducdt/templates/
// with one header line naming where the result goes, in whatever comment style the app uses:
//     # sell-output: ~/.config/btop/themes/sell.theme
// and placeholders: {{m3primary}} → #rrggbb · {{m3primary.strip}} → rrggbb · {{m3primary.rgb}} → r, g, b
// · {{mode}} → dark | light · {{term0}}…{{term15}}: the terminal colours kitty gets (6.15).
// Unknown names stay as written (listed by render, so the UI can say so).

const HEADER = /^.*\bsell-output:\s*(.+?)\s*(?:\*\/|-->|#\})?\s*$/;

// → { output: as written ("" when there is no header), body: the text without the header line }
function parse(text) {
    const lines = String(text || "").split("\n");
    for (let i = 0; i < Math.min(lines.length, 5); i++) {
        const m = HEADER.exec(lines[i]);
        if (m) return { output: m[1], body: lines.slice(0, i).concat(lines.slice(i + 1)).join("\n") };
    }
    return { output: "", body: String(text || "") };
}

// The output path, absolute, inside home only; never the templates folder, the shell's own config or
// state, nor anything with ".." in it. null = refused.
function resolveOutput(out, home, templatesDir) {
    let p = String(out || "").trim();
    const h = String(home || "").replace(/\/$/, "");
    if (!p || !h) return null;
    if (p === "~" || p.startsWith("~/")) p = h + p.slice(1);
    else if (p.startsWith("$HOME/")) p = h + p.slice(5);
    if (!p.startsWith(h + "/") || p.split("/").some(s => s === ".." || s === ".") || /[\0\n]/.test(p) || p.endsWith("/")) return null;
    const td = String(templatesDir || "").replace(/\/$/, "");
    if (td && (p === td || p.startsWith(td + "/"))) return null;
    if (p.startsWith(h + "/.config/hoangducdt/") || p.startsWith(h + "/.local/state/hoangducdt/")) return null;
    return p;
}

function _rgb(h) { return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); }

// → { text, unknown: [names left as written] }
// extra: more names (term0…term15, lib/export.js terminalPalette) — a plain object, the palette may be a QML one
function render(body, palette, mode, extra) {
    const unknown = [];
    const text = String(body || "").replace(/\{\{\s*([A-Za-z0-9_]+)(?:\.(strip|rgb))?\s*\}\}/g, (all, name, fmt) => {
        if (name === "mode" && !fmt) return mode === "light" ? "light" : "dark";
        const v = extra && typeof extra[name] === "string" ? extra[name] : palette ? palette[name] : undefined;
        if (typeof v !== "string" || !/^#[0-9a-fA-F]{6}$/.test(v)) { if (unknown.indexOf(name) < 0) unknown.push(name); return all; }
        const hex = v.toLowerCase();
        if (fmt === "strip") return hex.slice(1);
        if (fmt === "rgb") return _rgb(hex).join(", ");
        return hex;
    });
    return { text, unknown };
}

if (typeof module !== "undefined") module.exports = { parse, resolveOutput, render };
