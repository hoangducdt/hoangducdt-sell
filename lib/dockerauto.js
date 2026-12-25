const MSG = {
    died: "Container %1 dừng vì lỗi (mã %2)",
    oom: "Container %1 hết RAM",
    sick: "Container %1 báo không khoẻ",
    healed: "Container %1 không khoẻ, đã khởi động lại",
    healfail: "Container %1 không khoẻ và không khởi động lại được",
    gaveup: "Container %1 vẫn không khoẻ sau %2 lần khởi động lại, đã thôi thử",
    newimage: "Có bản mới cho container %1: %2",
    updated: "Đã cập nhật bộ %1: %2",
    rolledback: "Bản mới của bộ %1 không chạy được, đã trả về bản cũ: %2",
    updatefail: "Không cập nhật được bộ %1: %2",
    backup: "Đã sao lưu container %1",
    backupfail: "Không sao lưu được container %1: %2"
};
const BAD = ["died", "oom", "sick", "healfail", "gaveup", "rolledback", "updatefail", "backupfail"];
const SILENT = ["backup"];
const KEEPS = [3, 7, 14, 30];
const HOURS = [0, 3, 6, 12, 18, 21];
const _line = v => String(v).replace(/[\r\n]+/g, " ");
const _list = v => Array.isArray(v) ? v.filter(x => typeof x === "string" && x && !/[\r\n]/.test(x)) : [];

function conf(a, tr) {
    const c = a || {}, out = [];
    for (const k of ["watch", "heal", "check", "linger"]) if (c[k] === true) out.push(k + "=1");
    out.push("hour=" + (HOURS.indexOf(c.hour) >= 0 ? c.hour : 3), "keep=" + (KEEPS.indexOf(c.keep) >= 0 ? c.keep : 7));
    if (typeof c.backupDir === "string" && c.backupDir.startsWith("/")) out.push("dir=" + _line(c.backupDir));
    for (const d of _list(c.update)) out.push("update=" + d);
    for (const n of _list(c.backup)) out.push("backup=" + n);
    for (const k of Object.keys(MSG)) if (SILENT.indexOf(k) < 0) out.push("msg." + k + "=" + _line(tr(MSG[k])));
    return out.join("\n") + "\n";
}
function any(a) { return !!a && (a.watch === true || a.heal === true || a.check === true || _list(a.update).length > 0 || (_list(a.backup).length > 0 && !!a.backupDir)); }
function toggled(list, v) { const l = _list(list); return l.indexOf(v) >= 0 ? l.filter(x => x !== v) : l.concat([v]); }

function parseStatus(text) {
    const s = { exec: "", watch: false, running: false, timer: false, linger: false, last: 0, log: [] };
    let log = false;
    for (const l of String(text || "").split("\n")) {
        if (l === "@@log") { log = true; continue; }
        if (log) {
            const f = l.split("\t");
            if (f.length >= 3 && MSG[f[1]]) s.log.unshift({ time: Number(f[0]) * 1000, kind: f[1], name: f[2], detail: f[3] || "", bad: BAD.indexOf(f[1]) >= 0 });
            continue;
        }
        const i = l.indexOf("="), k = l.slice(0, i), v = l.slice(i + 1);
        if (k === "exec") s.exec = v;
        else if (k === "watch" || k === "timer") s[k] = v === "active";
        else if (k === "daily") s.running = v === "activating" || v === "active";
        else if (k === "linger") s.linger = v === "yes";
        else if (k === "last") s.last = (Number(v) || 0) * 1000;
    }
    return s;
}
function text(e, tr) { return tr(MSG[e.kind]).replace("%1", () => e.name).replace("%2", () => e.detail); }

if (typeof module !== "undefined") module.exports = { MSG, BAD, KEEPS, HOURS, conf, any, toggled, parseStatus, text };
