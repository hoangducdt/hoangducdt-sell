// 6.82: disk usage & cleanup (dashboard → Ổ đĩa, services/Storage.qml). The mounts' bars reuse
// lib/widgets.js parseMounts + lib/diskwarn.js parseDf / level; here: the home's biggest folders and
// files (read on demand, low priority, one filesystem, time-limited) and the cleanups with their sizes.
// Plain functions (no .pragma): also loaded by node for the tests.

const LOW = ["timeout", "120", "nice", "-n", "19", "ionice", "-c3"];
function _abs(p) { return typeof p === "string" && p.startsWith("/") && !/[\n\r]/.test(p) && p !== "/" ? p.replace(/\/+$/, "") : null; }

function duArgv(home) { const h = _abs(home); return h ? LOW.concat(["du", "-x", "-B1", "-d1", "--", h]) : null; }
function bigArgv(home) {
    const h = _abs(home);
    return h ? LOW.concat(["find", h, "-xdev", "-type", "f", "-size", "+100M", "-printf", "%s\\t%p\\n"]) : null;
}

function _lines(text) {
    const out = [];
    for (const line of String(text || "").split("\n")) {
        const m = /^(\d+)\t(\/.*)$/.exec(line);
        if (m) out.push({ bytes: Number(m[1]), path: m[2] });
    }
    return out;
}
function parseDu(text, home) {
    const h = _abs(home);
    if (!h) return [];
    return _lines(text).filter(x => x.path.startsWith(h + "/") && x.path.indexOf("/", h.length + 1) < 0)
        .sort((a, b) => b.bytes - a.bytes).slice(0, 12)
        .map(x => ({ path: x.path, name: x.path.slice(h.length + 1), bytes: x.bytes }));
}
function parseBig(text) {
    return _lines(text).sort((a, b) => b.bytes - a.bytes).slice(0, 15).map(x => {
        const i = x.path.lastIndexOf("/");
        return { path: x.path, name: x.path.slice(i + 1), dir: x.path.slice(0, i) || "/", bytes: x.bytes };
    });
}

// "… take up 49.6M in the file system." → bytes (-1: not read)
const UNIT = { B: 1, K: 1024, M: 1024 ** 2, G: 1024 ** 3, T: 1024 ** 4 };
function parseJournal(text) {
    const m = /take up ([\d.]+)([BKMGT])/.exec(String(text || ""));
    return m ? Math.round(parseFloat(m[1]) * UNIT[m[2]]) : -1;
}
function parseSize(text) { const m = /^(\d+)\s/.exec(String(text || "")); return m ? Number(m[1]) : -1; }

// the cleanups: pacman's package cache (keep the newest version of each — paccache), the system journal
// (down to 100 MB), the thumbnails cache; the trash is services/Trash.qml's
const CLEANS = ["pacman", "journal", "thumbs"];
function sizeArgv(kind, home) {
    if (kind === "pacman") return ["du", "-sB1", "--", "/var/cache/pacman/pkg"];
    if (kind === "journal") return ["journalctl", "--disk-usage"];
    const h = _abs(home);
    return kind === "thumbs" && h ? ["du", "-sB1", "--", h + "/.cache/thumbnails"] : null;
}
function cleanArgv(kind, home) {
    if (kind === "pacman") return ["pkexec", "paccache", "-rk1"];
    if (kind === "journal") return ["pkexec", "journalctl", "--vacuum-size=100M"];
    const h = _abs(home);
    return kind === "thumbs" && h ? ["rm", "-rf", "--", h + "/.cache/thumbnails"] : null;
}

function human(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return b + " B";
    const u = ["KB", "MB", "GB", "TB"];
    let v = b / 1024, i = 0;
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10) + " " + u[i];
}

if (typeof module !== "undefined") module.exports = { duArgv, bigArgv, parseDu, parseBig, parseJournal, parseSize, CLEANS, sizeArgv, cleanArgv, human };
