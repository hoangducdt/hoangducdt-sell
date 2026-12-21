const UNIT = "hoangducdt-backup";
const DROPIN = UNIT + ".timer.d/schedule.conf";

function parseService(text) {
    const m = /^ExecStart=\S*restic -r "([^"]+)" --password-file "([^"]+)" backup/m.exec(String(text || ""));
    if (!m) return null;
    const keep = {};
    const post = /^ExecStartPost=.*$/m.exec(text);
    for (const k of ["daily", "weekly", "monthly"]) {
        const n = post && new RegExp("--keep-" + k + " (\\d+)").exec(post[0]);
        if (n) keep[k] = parseInt(n[1], 10);
    }
    return { repo: m[1], key: m[2], keep };
}

function parseShow(text) {
    const out = {};
    for (const line of String(text || "").split("\n")) {
        const i = line.indexOf("=");
        if (i > 0) out[line.slice(0, i)] = line.slice(i + 1);
    }
    return out;
}
function stamp(v) {
    const m = /^@(\d+)$/.exec(String(v || "").trim());
    return m ? parseInt(m[1], 10) * 1000 : 0;
}
function status(svc, timer) {
    const active = svc.ActiveState === "activating" || svc.ActiveState === "active";
    return {
        running: active,
        failed: !active && (svc.ActiveState === "failed" || (svc.Result !== undefined && svc.Result !== "" && svc.Result !== "success")),
        last: stamp(svc.ExecMainExitTimestamp) || stamp(timer.LastTriggerUSec),
        next: stamp(timer.NextElapseUSecRealtime),
        enabled: timer.UnitFileState === "enabled"
    };
}

function parseSnapshots(text) {
    let list;
    try { list = JSON.parse(String(text || "")); } catch (e) { return null; }
    if (!Array.isArray(list)) return null;
    return list.filter(s => s && /^[0-9a-f]{8,64}$/.test(s.id || "")).map(s => {
        const sum = s.summary || {};
        return {
            id: s.id, short: s.short_id || s.id.slice(0, 8), time: Date.parse(s.time) || 0,
            paths: Array.isArray(s.paths) ? s.paths : [], host: s.hostname || "",
            files: sum.total_files_processed || 0, bytes: sum.total_bytes_processed || 0, added: sum.data_added || 0
        };
    }).sort((a, b) => b.time - a.time);
}

const CAL_RE = /^(00\/6:00:00|(Mon )?\*-\*-\* ([01][0-9]|2[0-3]):00:00)$/;
function calendar(freq, hour) {
    const h = Math.max(0, Math.min(23, Math.round(Number(hour) || 0)));
    const hh = (h < 10 ? "0" : "") + h + ":00:00";
    if (freq === "6h") return "00/6:00:00";
    if (freq === "weekly") return "Mon *-*-* " + hh;
    if (freq === "daily") return "*-*-* " + hh;
    return null;
}
function parseSchedule(text) {
    let cal = "";
    for (const line of String(text || "").split("\n")) {
        const m = /^OnCalendar=(.*)$/.exec(line.trim());
        if (m) cal = m[1].trim();
    }
    if (!CAL_RE.test(cal)) return { freq: "daily", hour: 0, custom: cal !== "" };
    if (cal === "00/6:00:00") return { freq: "6h", hour: 0 };
    const h = parseInt(/(\d\d):00:00$/.exec(cal)[1], 10);
    return { freq: cal.indexOf("Mon ") === 0 ? "weekly" : "daily", hour: h };
}

function unitArgv(action) {
    if (action === "start" || action === "stop") return ["systemctl", "--user", action, "--no-block", UNIT + ".service"];
    if (action === "enable" || action === "disable") return ["systemctl", "--user", action, "--now", UNIT + ".timer"];
    return null;
}
const abs = p => typeof p === "string" && p.charAt(0) === "/" && !/[\n\r\0]/.test(p) && p.split("/").indexOf("..") < 0;
function snapshotsArgv(repo, key) {
    return abs(repo) && abs(key) ? ["restic", "-r", repo, "--password-file", key, "snapshots", "--json", "--no-lock"] : null;
}
function restoreArgv(repo, key, id, target, include) {
    if (!snapshotsArgv(repo, key) || !/^[0-9a-f]{8,64}$/.test(String(id)) || !abs(target) || target.replace(/\/+$/, "") === "") return null;
    if (include && !abs(include)) return null;
    return ["restic", "-r", repo, "--password-file", key, "restore", id, "--target", target].concat(include ? ["--include", include] : []);
}
function restoreTarget(home, snap, name) {
    const d = new Date(snap.time || 0), p = n => (n < 10 ? "0" : "") + n;
    return String(home || "").replace(/\/+$/, "") + "/" + (name || "Restored backup") + "/" + d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "-" + snap.short;
}
function sameDisk(dir, home) {
    const h = String(home || "").replace(/\/+$/, "");
    return h !== "" && (dir === h || String(dir).indexOf(h + "/") === 0);
}
function size(n) {
    const u = ["B", "KB", "MB", "GB", "TB"];
    let i = 0, v = Number(n) || 0;
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return (i ? v.toFixed(v < 10 ? 1 : 0) : String(v)) + " " + u[i];
}

if (typeof module !== "undefined") module.exports = { UNIT, DROPIN, CAL_RE, parseService, parseShow, stamp, status, parseSnapshots, calendar, parseSchedule, unitArgv, snapshotsArgv, restoreArgv, restoreTarget, sameDisk, size };
