const MAC_RE = /^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$/;
const PAIRED_RE = /^Device ([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5}) (.+)$/;

function _real(p) {
    try { const s = decodeURIComponent(String(p || "")); return s.indexOf("\uFFFD") < 0 && s.charAt(0) === "/" && !/[\n\0]/.test(s) ? s : ""; } catch (e) { return ""; }
}
function _abs(f) { return typeof f === "string" && f.charAt(0) === "/" && !/[\n\0]/.test(f); }

function sendable(entries) {
    return (entries || []).filter(e => e && !e.d && !e.b).map(e => _real(e.p)).filter(p => p !== "");
}
function pairedArgv() { return ["bluetoothctl", "--timeout", "3", "devices", "Paired"]; }
function parsePaired(text) {
    const seen = {};
    const out = [];
    for (const line of String(text || "").split("\n")) {
        const m = PAIRED_RE.exec(line.trim());
        if (!m || seen[m[1].toUpperCase()]) continue;
        seen[m[1].toUpperCase()] = true;
        out.push({ mac: m[1].toUpperCase(), name: m[2].trim() });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name) || a.mac.localeCompare(b.mac));
}
function emailArgv(files) {
    const fs = (files || []).filter(_abs);
    if (!fs.length || fs.length !== (files || []).length) return null;
    return fs.reduce((a, f) => a.concat(["--attach", f]), ["xdg-email"]);
}
function btQueue(mac, files) {
    if (!MAC_RE.test(String(mac || ""))) return [];
    return (files || []).filter(_abs).map(file => ({ mac, file }));
}
function shareText(files) {
    const fs = files || [];
    return fs.length === 1 ? { one: true, name: fs[0].slice(fs[0].lastIndexOf("/") + 1), count: 1 } : { one: false, name: "", count: fs.length };
}

if (typeof module !== "undefined") module.exports = { sendable, pairedArgv, parsePaired, emailArgv, btQueue, shareText };
