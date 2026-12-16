// 6.109: the desktop "Shortcuts" widget (modules/widgets/ShortcutsView.qml): a grid of tiles, one per line
// of its "items" option — "[label |] target", the target an app (desktop id or name), a URL (http(s),
// mailto, file), a path (/… or ~/…) or a command ("$ cmd" or "> cmd"). Lines starting with # are skipped.
// Plain functions (no .pragma): also loaded by node for the tests.

const MAX = 24;

function _host(u) { const m = /^[a-z]+:\/\/(?:www\.)?([^/?#]+)/i.exec(u); return m ? m[1] : u; }

function parse(text, home) {
    const out = [];
    for (const raw of String(text || "").split("\n")) {
        const line = raw.trim();
        if (!line || line.charAt(0) === "#" || out.length >= MAX) continue;
        const bar = line.indexOf("|");
        let label = bar >= 0 ? line.slice(0, bar).trim() : "", t = (bar >= 0 ? line.slice(bar + 1) : line).trim();
        if (!t) continue;
        let kind;
        if (/^(\$|>)\s*/.test(t)) { kind = "cmd"; t = t.replace(/^(\$|>)\s*/, ""); if (!t) continue; if (!label) label = t; }
        else if (/^(https?:\/\/|mailto:|file:\/\/)/i.test(t)) { kind = "url"; if (!label) label = _host(t); }
        else if (t.charAt(0) === "/" || t === "~" || t.startsWith("~/")) {
            kind = "path";
            if (t.charAt(0) === "~") t = String(home || "") + t.slice(1);
            if (!label) label = t.replace(/\/+$/, "").split("/").pop() || t;
        } else kind = "app";
        out.push({ label, kind, target: t, icon: { cmd: "terminal", url: "public", path: "folder", app: "apps" }[kind] });
    }
    return out;
}

function argv(tile) {
    const t = tile && String(tile.target || "");
    if (!t) return null;
    if (tile.kind === "url") return /^(https?:\/\/|mailto:|file:\/\/)/i.test(t) ? ["xdg-open", t] : null;
    if (tile.kind === "path") return t.charAt(0) === "/" ? ["xdg-open", t] : null;
    if (tile.kind === "cmd") return ["sh", "-c", t];
    return null;
}

if (typeof module !== "undefined") module.exports = { MAX, parse, argv };
