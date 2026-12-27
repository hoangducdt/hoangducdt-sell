const ANSWERS = ["skip", "replace", "both", "stop"];
const ERROR_KEYS = {
    exists: "Đã có mục cùng tên",
    missing: "Không còn tìm thấy mục này",
    denied: "Không có quyền",
    space: "Hết chỗ trống",
    readonly: "Ổ chỉ đọc",
    name: "Tên không hợp lệ ở nơi này",
    big: "Tệp quá lớn cho ổ đích",
    device: "Ổ không trả lời",
    notdir: "Đích không phải thư mục",
    same: "Nguồn và đích là một",
    inside: "Không thể đưa thư mục vào chính nó",
    special: "Không chép được tệp đặc biệt",
    changed: "Tệp đã đổi trong lúc chép",
    type: "Không thay được thư mục bằng tệp hay ngược lại",
    kept: "Đã giữ bản cũ",
    other: "Không làm được"
};

function _abs(p) { return typeof p === "string" && p.charAt(0) === "/"; }
function _parent(p) { const i = p.lastIndexOf("/"); return i > 0 ? p.slice(0, i) : "/"; }
function _text(seg) {
    try { const s = decodeURIComponent(seg); return s.indexOf("\uFFFD") < 0 ? s : null; } catch (e) { return null; }
}
function _bytes(s) { return unescape(encodeURIComponent(s)).length; }

function copyLine(id, op, src, dir) {
    const list = (src || []).filter(_abs);
    if ((op !== "copy" && op !== "move") || !list.length || !_abs(dir)) return "";
    return JSON.stringify({ id, op, src: list, dir });
}
function renameLine(id, path, name) { return JSON.stringify({ id, op: "rename", path, name }); }
function mkdirLine(id, dir, name) { return JSON.stringify({ id, op: "mkdir", dir, name }); }
function answerLine(id, how, all) { return ANSWERS.indexOf(how) >= 0 ? JSON.stringify({ id, op: "answer", do: how, all: all === true }) : ""; }
function cancelLine(id) { return JSON.stringify({ id, op: "cancel" }); }

function cleanName(name) { return String(name || "").trim(); }
function nameProblem(name, names, own) {
    const s = String(name || "");
    if (!s.trim()) return "empty";
    if (s.indexOf("/") >= 0 || s.indexOf("\u0000") >= 0) return "slash";
    if (s === "." || s === "..") return "dot";
    if (_bytes(s) > 255) return "long";
    if (s !== own && (names || []).indexOf(s) >= 0) return "exists";
    return "";
}
function freshName(base, names) {
    const taken = new Set(names || []);
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(base + " (" + n + ")")) n++;
    return base + " (" + n + ")";
}

function clip(how, paths) {
    const seen = new Set(), list = [];
    for (const p of paths || []) if (_abs(p) && !seen.has(p)) { seen.add(p); list.push(p); }
    return { how: how === "cut" || how === "copy" ? how : "", paths: how === "cut" || how === "copy" ? list : [] };
}
function pasteOp(c) { return !c || !c.paths || !c.paths.length ? "" : c.how === "cut" ? "move" : c.how === "copy" ? "copy" : ""; }
function afterPaste(c) { return c && c.how === "cut" ? clip("", []) : c; }
function isCut(c, p) { return !!c && c.how === "cut" && c.paths.indexOf(p) >= 0; }

function undoFor(done) {
    if (!done) return null;
    if (done.op === "trash") return done.paths && done.paths.length ? { kind: "restore", paths: done.paths.slice() } : null;
    const made = (done.made || []).filter(m => m && _abs(m.to));
    if (!made.length) return null;
    if (done.op === "copy" || done.op === "mkdir") return { kind: "trash", paths: made.map(m => m.to) };
    if (done.op === "rename") {
        const from = made[0].from || "";
        const name = _text(from.slice(from.lastIndexOf("/") + 1));
        return name ? { kind: "rename", path: made[0].to, name } : null;
    }
    if (done.op === "move") {
        const groups = [];
        for (const m of made) {
            if (!_abs(m.from)) continue;
            const dir = _parent(m.from);
            let g = groups.find(x => x.dir === dir);
            if (!g) { g = { dir, src: [] }; groups.push(g); }
            g.src.push(m.to);
        }
        return groups.length ? { kind: "move", groups } : null;
    }
    return null;
}

const TRASH_SH = 'exec gio trash -- "$@"';
function trashArgv(paths) { return paths && paths.length ? ["sh", "-c", TRASH_SH, "sh"].concat(paths) : null; }
function restoreArgv(dir, paths) { return paths && paths.length ? ["bash", dir + "/scripts/trash-restore.sh"].concat(paths) : null; }

function errorKey(code) { return ERROR_KEYS[code] || ERROR_KEYS.other; }
function progressShare(p) {
    const r = p && p.allBytes > 0 ? p.bytes / p.allBytes : p && p.allFiles > 0 ? p.files / p.allFiles : 0;
    return Math.max(0, Math.min(1, r || 0));
}

if (typeof module !== "undefined")
    module.exports = { ANSWERS, copyLine, renameLine, mkdirLine, answerLine, cancelLine, cleanName, nameProblem, freshName, clip, pasteOp, afterPaste, isCut, undoFor, trashArgv, restoreArgv, errorKey, progressShare };
