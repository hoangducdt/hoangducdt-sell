const DISCOVER_SECONDS = 4;

function _str(x, max) { return typeof x === "string" ? x.slice(0, max) : ""; }
function _ip(x) { return typeof x === "string" && /^[0-9a-fA-F.:]{3,45}$/.test(x) ? x : ""; }

function parseLine(line) {
    let o;
    try { o = JSON.parse(String(line || "")); } catch (e) { return null; }
    if (!o || typeof o !== "object" || Array.isArray(o)) return null;
    if (o.t === "device") {
        const ip = _ip(o.ip), alias = _str(o.alias, 64);
        if (!ip || !alias) return null;
        const port = Number.isInteger(o.port) && o.port > 0 && o.port < 65536 ? o.port : 53317;
        return { t: "device", ip, alias, deviceType: _str(o.deviceType, 16), deviceModel: _str(o.deviceModel, 32),
                 port, protocol: o.protocol === "http" ? "http" : "https", fingerprint: _str(o.fingerprint, 128) };
    }
    if (o.t === "progress") {
        if (!Number.isFinite(o.sent) || !Number.isFinite(o.total)) return null;
        return { t: "progress", sent: o.sent, total: o.total };
    }
    if (o.t === "done") return { t: "done" };
    if (o.t === "ready") return { t: "ready", port: Number.isInteger(o.port) ? o.port : 0, fingerprint: _str(o.fingerprint, 128) };
    if (o.t === "ask") {
        const id = _str(o.id, 32);
        if (!id || !_ip(o.ip) || !Array.isArray(o.files)) return null;
        const files = o.files.filter(f => f && typeof f.name === "string").map(f => ({ name: f.name.slice(0, 200), size: Number.isFinite(f.size) ? f.size : 0 }));
        return { t: "ask", id, alias: _str(o.alias, 64) || o.ip, ip: o.ip, files, total: Number.isFinite(o.total) ? o.total : 0 };
    }
    if (o.t === "recv") return _str(o.id, 32) ? { t: "recv", id: o.id, name: _str(o.name, 200), path: _str(o.path, 4096) } : null;
    if (o.t === "finished") return _str(o.id, 32) ? { t: "finished", id: o.id, count: Number.isInteger(o.count) ? o.count : 0, dir: _str(o.dir, 4096) } : null;
    if (o.t === "expired") return _str(o.id, 32) ? { t: "expired", id: o.id } : null;
    if (o.t === "cancelled") return _str(o.id, 32) ? { t: "cancelled", id: o.id } : null;
    if (o.t === "error" || o.t === "warn") return { t: o.t, code: _str(o.code, 32) };
    return null;
}

function addDevice(list, d) {
    const key = x => x.fingerprint || x.ip;
    return (list || []).filter(x => key(x) !== key(d)).concat([d])
        .sort((a, b) => a.alias.localeCompare(b.alias) || a.ip.localeCompare(b.ip));
}

function _py(dir) { return ["python3", "-I", dir + "/scripts/localsend.py"]; }
function discoverArgv(dir, seconds, alias) {
    return _py(dir).concat(["discover", String(seconds || DISCOVER_SECONDS), String(alias || "").trim()]);
}
function sendArgv(dir, dev, alias, files) {
    const fs = (files || []).filter(f => typeof f === "string" && f !== "");
    const ip = _ip(dev && dev.ip);
    if (!ip || !fs.length) return null;
    return _py(dir).concat(["send", ip, String(dev.port || 53317), dev.protocol === "http" ? "http" : "https",
                            String(alias || "").trim()], fs);
}

function receiveArgv(dir, alias, folder, state) {
    return _py(dir).concat(["receive", "53317", "https", String(alias || "").trim(), String(folder || ""), String(state)]);
}
function sizeText(n) {
    const u = ["B", "KB", "MB", "GB", "TB"];
    let i = 0, v = Math.max(0, Number(n) || 0);
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return (i === 0 ? String(Math.round(v)) : v.toFixed(v < 10 ? 1 : 0)) + " " + u[i];
}
const _R = (typeof require !== "undefined") ? require("./reveal.js").reveal : null;
function askBody(a, reveal) {
    const r = reveal || _R;
    const fs = a.files || [], names = fs.slice(0, 5).map(f => "• " + r(f.name).text);
    if (fs.length > 5) names.push("… +" + (fs.length - 5));
    return sizeText(a.total) + (a.ip ? " · " + a.ip : "") + "\n" + names.join("\n");
}
function askAlias(a, reveal) { return (reveal || _R)(String(a.alias || a.ip || "")).text; }

const ERRORS = {
    rejected: "Thiết bị kia đã từ chối",
    pin: "Thiết bị kia yêu cầu mã PIN (chưa hỗ trợ)",
    busy: "Thiết bị kia đang nhận từ máy khác",
    unreachable: "Không kết nối được thiết bị",
    "bad-file": "Không đọc được tệp"
};
function errorLabel(code) { return ERRORS[code] || "Gửi không thành công"; }

const ICONS = { mobile: "smartphone", desktop: "computer", web: "language", headless: "dns", server: "dns" };
function iconOf(type) { return ICONS[type] || "devices"; }

const _ASK_ID = /^[0-9a-f]{1,32}$/;
function askArgv(id, notify) {
    if (!_ASK_ID.test(String(id))) return null;
    return ["sh", "-c", 'id=$1; shift; r=$("$@"); [ "$r" = accept ] || r=reject; printf "%s %s\\n" "$r" "$id"', "sh", String(id), "setpriv", "--pdeathsig", "INT"].concat(notify);
}
function answerLine(text) {
    const m = /^(accept|reject) ([0-9a-f]{1,32})$/.exec(String(text || "").trim());
    return m ? m[1] + " " + m[2] + "\n" : "";
}

if (typeof module !== "undefined") module.exports = { askAlias, askArgv, answerLine, DISCOVER_SECONDS, parseLine, addDevice, discoverArgv, sendArgv, receiveArgv, sizeText, askBody, errorLabel, iconOf };
