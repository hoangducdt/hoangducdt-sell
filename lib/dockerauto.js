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
    skipped: "Bỏ qua việc Docker hằng ngày (sao lưu, kiểm bản mới): %2",
    backupfail: "Không sao lưu được container %1: %2",
    restored: "Đã khôi phục container %1 từ bản sao lưu",
    restorefail: "Không khôi phục container %1, dữ liệu không đổi: %2",
    restoreback: "Khôi phục container %1 bị lỗi, đã trả dữ liệu như cũ: %2",
    restorehalf: "Khôi phục container %1 bị lỗi giữa chừng. Dữ liệu trước đó còn ở %2"
};
const WHY = {
    gone: "container không còn",
    empty: "không có volume hay thư mục nào để dùng",
    broken: "bản sao lưu bị hỏng",
    nested: "có thư mục gắn lồng trong nhau",
    shell: "image của container không có công cụ để thay dữ liệu",
    shared: "dữ liệu đang được dùng bởi container khác:",
    safety: "không lưu được trạng thái hiện tại",
    inside: "thư mục sao lưu nằm trong dữ liệu của container, hãy chọn thư mục khác",
    half: "lần khôi phục trước bị lỗi giữa chừng, hãy khôi phục lại hoặc chạy container trước",
    write: "không ghi được vào dữ liệu của container",
    envgone: "không còn tệp biến môi trường",
    unset: "thiếu giá trị cho biến:",
    busy: "việc Docker khác đang chạy",
    stopped: "Docker đang dừng"
};
const BAD = ["died", "oom", "sick", "healfail", "gaveup", "rolledback", "updatefail", "skipped", "backupfail", "restorefail", "restoreback", "restorehalf"];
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
    for (const k of Object.keys(WHY)) out.push("msg.why." + k + "=" + _line(tr(WHY[k])));
    return out.join("\n") + "\n";
}
function _watches(a) { return !!a && (a.watch === true || a.heal === true); }
function _daily(a) { return !!a && (a.check === true || _list(a.update).length > 0 || (_list(a.backup).length > 0 && !!a.backupDir)); }
function any(a) { return _watches(a) || _daily(a); }
function stuck(a, st) { return (_watches(a) && !st.watch) || (_daily(a) && !st.timer); }
function toggled(list, v) { const l = _list(list); return l.indexOf(v) >= 0 ? l.filter(x => x !== v) : l.concat([v]); }

function parseStatus(text) {
    const s = { watch: false, running: false, timer: false, linger: false, last: 0, restoring: "", backups: [], log: [] };
    const sets = {};
    let log = false, files = false;
    for (const l of String(text || "").split("\n")) {
        if (l === "@@backups") { files = true; continue; }
        if (files && l !== "@@log") {
            const m = /^([^/]+)\/(\d{8}-\d{6})\/[^\t]+\t(\d+)$/.exec(l);
            if (m) { const b = sets[m[1]] = sets[m[1]] || {}; b[m[2]] = (b[m[2]] || 0) + Number(m[3]); }
            continue;
        }
        if (l === "@@log") { log = true; files = false; continue; }
        if (log) {
            const f = l.split("\t");
            if (f.length >= 3 && MSG[f[1]]) s.log.unshift({ time: Number(f[0]) * 1000, kind: f[1], name: f[2], detail: f[3] || "", bad: BAD.indexOf(f[1]) >= 0 });
            continue;
        }
        const i = l.indexOf("="), k = l.slice(0, i), v = l.slice(i + 1);
        if (k === "watch" || k === "timer") s[k] = v === "active";
        else if (k === "daily") s.running = v === "activating" || v === "active";
        else if (k === "linger") s.linger = v === "yes";
        else if (k === "restoring") s.restoring = v;
        else if (k === "last") s.last = (Number(v) || 0) * 1000;
    }
    s.backups = Object.keys(sets).sort().map(name => ({ name, copies: Object.keys(sets[name]).sort().reverse().map(stamp => ({ stamp, bytes: sets[name][stamp] })) }));
    return s;
}
function when(stamp) { const m = /^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)/.exec(stamp); return m ? m[3] + "/" + m[2] + "/" + m[1] + " " + m[4] + ":" + m[5] : stamp; }
function text(e, tr) { return tr(MSG[e.kind]).replace("%1", () => e.name).replace("%2", () => e.detail); }

if (typeof module !== "undefined") module.exports = { MSG, WHY, BAD, KEEPS, HOURS, conf, any, stuck, toggled, parseStatus, when, text };
