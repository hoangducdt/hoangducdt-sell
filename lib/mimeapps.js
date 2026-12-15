// 6.23: default applications per file kind and for any MIME type (Settings → Apps, xdg-mime).
// Candidates: visible apps of the kind's category, plus every app whose .desktop file declares the
// MIME type (HANDLERS_SH) — so a PDF reader or a music player shows up without a matching category.
const KINDS = [
    { key: "browser", cat: "WebBrowser", mimes: ["x-scheme-handler/http", "x-scheme-handler/https", "text/html"] },
    { key: "files", cat: "FileManager", mimes: ["inode/directory"] },
    { key: "mail", cat: "Email", mimes: ["x-scheme-handler/mailto"] },
    { key: "video", cat: "Video", mimes: ["video/mp4", "video/x-matroska", "video/webm"] },
    { key: "image", cat: "Viewer", mimes: ["image/png", "image/jpeg", "image/webp"] },
    { key: "pdf", cat: "", mimes: ["application/pdf"] },
    { key: "music", cat: "Audio", mimes: ["audio/mpeg", "audio/flac", "audio/ogg", "audio/x-wav", "audio/mp4"] },
    { key: "text", cat: "TextEditor", mimes: ["text/plain", "text/markdown", "application/x-shellscript"] }
];

function kind(key) { return KINDS.find(k => k.key === key) || null; }

const MIME_RE = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i;
function validMime(s) { return typeof s === "string" && s.length < 128 && MIME_RE.test(s); }
function normalizeMime(s) { return String(s ?? "").trim().toLowerCase(); }

// argv that makes desktop entry `id` the default for `mimes`; null when anything looks wrong
function setArgv(id, mimes) {
    let d = String(id ?? "");
    if (!d.endsWith(".desktop")) d += ".desktop";
    if (!/^[A-Za-z0-9_][A-Za-z0-9_.+-]*\.desktop$/.test(d)) return null;
    if (!Array.isArray(mimes) || mimes.length === 0 || !mimes.every(validMime)) return null;
    return ["xdg-mime", "default", d, ...mimes];
}

function customList(v) { return Array.isArray(v) ? v.filter(validMime) : []; }
function addCustom(list, mime) {
    const l = customList(list), m = normalizeMime(mime);
    return validMime(m) && !l.includes(m) ? [...l, m] : l;
}
function removeCustom(list, mime) { return customList(list).filter(m => m !== mime); }

// $1 = MIME type → one desktop id per line (XDG: path under applications/, "/" → "-"), user dir first
const HANDLERS_SH =
    'm=$1; IFS=:\n' +
    'for d in "${XDG_DATA_HOME:-$HOME/.local/share}" ${XDG_DATA_DIRS:-/usr/local/share:/usr/share}; do\n' +
    '  a="$d/applications"; [ -d "$a" ] || continue\n' +
    "  find \"$a\" -name '*.desktop' -exec awk -v m=\"$m\" -v p=\"$a/\" " +
    "'/^MimeType=/{ n = split(substr($0, 10), t, \";\"); for (i = 1; i <= n; i++) if (t[i] == m) { f = substr(FILENAME, length(p) + 1); gsub(\"/\", \"-\", f); print f; break } }' {} +\n" +
    'done\n';

function parseHandlers(text) {
    const out = [];
    for (const l of String(text ?? "").split("\n")) {
        const s = l.trim();
        if (/\.desktop$/.test(s) && !out.includes(s)) out.push(s);
    }
    return out;
}

// visible apps ([{ id, name, categories }]) of category `cat` or whose id.desktop is in `handlers`
function candidates(apps, cat, handlers) {
    const h = new Set(handlers || []);
    return (apps || []).filter(a => (cat && (a.categories || []).includes(cat)) || h.has(a.id + ".desktop"))
        .sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

if (typeof module !== "undefined")
    module.exports = { KINDS, kind, validMime, normalizeMime, setArgv, customList, addCustom, removeCustom, HANDLERS_SH, parseHandlers, candidates };
