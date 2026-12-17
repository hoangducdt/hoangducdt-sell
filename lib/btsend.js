// 6.102.2: send a file to a paired Bluetooth device (OBEX Object Push through obexd):
// scripts/bt-sendfile.sh does the D-Bus calls; this builds its call and reads its last line.
// Plain functions (no .pragma): also loaded by node for the tests.

const MAC_RE = /^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$/;
// why it failed → the words shown (Vietnamese source, I18n.tr in QML); anything else is obexd's own text
const REASONS = {
    "no-file": "Không đọc được tệp",
    "no-gdbus": "Thiếu gdbus (glib2)",
    "no-obex": "Chưa có obexd (gói bluez-obex)",
    "rejected": "Thiết bị từ chối hoặc huỷ",
    "timeout": "Quá 10 phút chưa xong",
    "cancelled": "Đã dừng gửi",
    "bad-address": "Địa chỉ thiết bị không hợp lệ"
};

function argv(script, mac, file) {
    if (!script || !MAC_RE.test(String(mac || "")) || typeof file !== "string" || file.charAt(0) !== "/" || /[\n\0]/.test(file)) return null;
    return [script, mac, file];
}
// → { ok: true } | { ok: false, reason: "<key>" | "", text: "<obexd's message>" }
function parse(out) {
    const lines = String(out || "").split("\n").map(l => l.trim()).filter(l => l.charAt(0) === "@");
    const last = lines[lines.length - 1] || "";
    if (last === "@done") return { ok: true };
    const why = last.startsWith("@fail") ? last.slice(5).trim() : "";
    return REASONS[why] ? { ok: false, reason: why, text: "" } : { ok: false, reason: "", text: why };
}

if (typeof module !== "undefined") module.exports = { REASONS, argv, parse };
