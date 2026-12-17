// 6.131: LAN file sharing that LocalSend devices understand (protocol v2, credits in CREDITS.md). The
// network side is scripts/localsend.py (multicast discovery, HTTP(S) transfer); this file turns its JSON
// lines into rows and builds its argv. Docs: docs/6.131-localsend.md.

const DISCOVER_SECONDS = 4;

function _str(x, max) { return typeof x === "string" ? x.slice(0, max) : ""; }
function _ip(x) { return typeof x === "string" && /^[0-9a-fA-F.:]{3,45}$/.test(x) ? x : ""; }

// One stdout line → { t, … } or null (junk, an unknown kind, a device without ip / alias)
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
    if (o.t === "error" || o.t === "warn") return { t: o.t, code: _str(o.code, 32) };
    return null;
}

// The device list with d added (a device seen again replaces its row: by fingerprint, else ip), by name
function addDevice(list, d) {
    const key = x => x.fingerprint || x.ip;
    return (list || []).filter(x => key(x) !== key(d)).concat([d])
        .sort((a, b) => a.alias.localeCompare(b.alias) || a.ip.localeCompare(b.ip));
}

function _py(dir) { return ["python3", "-I", dir + "/scripts/localsend.py"]; }
function discoverArgv(dir, seconds, alias) {
    return _py(dir).concat(["discover", String(seconds || DISCOVER_SECONDS), String(alias || "").trim()]);
}
// null when there is nothing to send, or the ip is not an address (it is an argument of the script)
function sendArgv(dir, dev, alias, files) {
    const fs = (files || []).filter(f => typeof f === "string" && f !== "");
    const ip = _ip(dev && dev.ip);
    if (!ip || !fs.length) return null;
    return _py(dir).concat(["send", ip, String(dev.port || 53317), dev.protocol === "http" ? "http" : "https",
                            String(alias || "").trim()], fs);
}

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

if (typeof module !== "undefined") module.exports = { DISCOVER_SECONDS, parseLine, addDevice, discoverArgv, sendArgv, errorLabel, iconOf };
