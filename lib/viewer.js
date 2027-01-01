const EXT = ["png", "jpg", "jpeg", "jpe", "webp", "avif", "gif", "svg", "svgz", "bmp", "ico", "tif", "tiff", "jxl", "heic", "heif", "tga", "pbm", "pgm", "ppm"];
const MOVING = ["gif", "webp"];
const MIN_SCALE = 0.02, MAX_SCALE = 32, STEP = 1.25;

function _ext(p) { const b = String(p || "").split("/").pop(), i = b.lastIndexOf("."); return i > 0 ? b.slice(i + 1).toLowerCase() : ""; }
function isImage(p) { return EXT.indexOf(_ext(p)) >= 0; }
function moves(p) { return MOVING.indexOf(_ext(p)) >= 0; }
function vector(p) { return /^svgz?$/.test(_ext(p)); }
function filters() { return EXT.map(e => "*." + e); }
function nameOf(p) { return String(p || "").split("/").pop(); }
function dirOf(p) { const s = String(p || ""), i = s.lastIndexOf("/"); return i > 0 ? s.slice(0, i) : "/"; }
function uriOf(p) { return typeof p === "string" && p.charAt(0) === "/" ? "file://" + p.split("/").map(encodeURIComponent).join("/") : ""; }

function args(env) {
    const n = Math.max(0, Math.min(10000, parseInt(env("SELL_APP_ARGC"), 10) || 0)), out = [];
    for (let i = 0; i < n; i++) {
        const v = env("SELL_APP_ARG" + i);
        if (typeof v === "string" && (v.charAt(0) === "/" || v === "trash:///")) out.push(v);
    }
    return out;
}

function step(i, delta, n) { return n > 0 ? (((i + delta) % n) + n) % n : -1; }
function afterRemoval(list, i) {
    const left = list.filter((_, k) => k !== i);
    return { list: left, index: left.length ? Math.min(i, left.length - 1) : -1 };
}

function afterTrash(current, trashed, next) { return current === trashed ? next : current; }

function turned(w, h, rot) { return rot % 180 ? { w: h, h: w } : { w, h }; }
function fitScale(w, h, vw, vh, max) { return w > 0 && h > 0 && vw > 0 && vh > 0 ? Math.min(vw / w, vh / h, max) : 1; }
function clampScale(s, fit) { return Math.max(Math.min(MIN_SCALE, fit), Math.min(MAX_SCALE, s)); }
function clampPan(v, w, h, vw, vh) {
    const mx = Math.max(0, (w * v.scale - vw) / 2), my = Math.max(0, (h * v.scale - vh) / 2);
    return { scale: v.scale, x: Math.max(-mx, Math.min(mx, v.x)), y: Math.max(-my, Math.min(my, v.y)) };
}
function zoomAt(v, scale, cx, cy) {
    const k = scale / v.scale;
    return { scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
}
function percent(scale, dpr) { return Math.round(scale * (dpr || 1) * 100); }

const COPY_SH = 'case "$2" in png) exec wl-copy -t image/png < "$1" ;; esac; t=$(mktemp) && magick "-[0]" "png:$t" < "$1" && wl-copy -t image/png < "$t"; r=$?; rm -f -- "$t"; exit $r';
function copyArgv(p) { return ["sh", "-c", COPY_SH, "sh", p, _ext(p)]; }
function trashArgv(p) { return ["gio", "trash", "--", p]; }
const SHELL_SH = 'd=$1; shift; timeout 5 qs ipc -p "$d/shell.qml" call "$@" 2>/dev/null || exec timeout 5 qs ipc -c hoangducdt call "$@"';
function shellArgv(dir, call) { return ["sh", "-c", SHELL_SH, "sh", dir].concat(call); }
const LAUNCH_SH = 'IFS=:; for d in "${XDG_DATA_HOME:-$HOME/.local/share}" ${XDG_DATA_DIRS:-/usr/local/share:/usr/share}; do a="$d/applications"; f="$a/$1"; ' +
    '[ -f "$f" ] || f=$(find "$a" -mindepth 2 -name "*.desktop" 2>/dev/null | while IFS= read -r p; do r=${p#"$a/"}; [ "$(printf %s "$r" | tr / -)" = "$1" ] && { printf %s "$p"; break; }; done); ' +
    '[ -n "$f" ] && { gio launch "$f" "$2" && exit 0; break; }; done; [ -z "$3" ] || notify-send -a "Hoàng Đức Sell" -- "$3"; exit 1';
function launchArgv(id, p, trouble) { return /^[A-Za-z0-9_][A-Za-z0-9_.+-]*$/.test(String(id || "")) ? ["sh", "-c", LAUNCH_SH, "sh", id + ".desktop", p, trouble || ""] : null; }
const INFO_SH = 'stat -L -c "%s %Y" -- "$1" && file -L -b --mime-type -- "$1"';
function infoArgv(p) { return ["sh", "-c", INFO_SH, "sh", p]; }
function parseInfo(text) {
    const l = String(text || "").split("\n"), m = /^(\d+) (\d+)$/.exec(l[0] || "");
    return m ? { size: Number(m[1]), mtime: Number(m[2]) * 1000, mime: (l[1] || "").trim() } : null;
}

if (typeof module !== "undefined")
    module.exports = { EXT, MIN_SCALE, MAX_SCALE, STEP, isImage, moves, vector, filters, nameOf, dirOf, uriOf, args, step, afterRemoval, afterTrash, turned, fitScale, clampScale, clampPan, zoomAt, percent, copyArgv, trashArgv, shellArgv, launchArgv, infoArgv, parseInfo };
