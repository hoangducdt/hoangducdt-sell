// 6.52: Quick Settings tiles in the system panel — which are shown, in which order.
// Config syspanel.tiles: { order: [ids], hidden: [ids] }; ids the panel does not know are dropped,
// tiles it knows but the order does not name (new ones) come after, in the default order.

// every tile the panel knows, in the default order (labels in Vietnamese, I18n.tr'd in QML)
const TILES = [
    { id: "wifi", icon: "wifi", label: "Wi-Fi / mạng dây" }, { id: "bluetooth", icon: "bluetooth", label: "Bluetooth" },
    { id: "airplane", icon: "flight", label: "Chế độ máy bay" }, { id: "vpn", icon: "vpn_lock", label: "VPN" },
    { id: "wol", icon: "settings_power", label: "Wake-on-LAN" },   // 6.154
    { id: "location", icon: "location_on", label: "Định vị" },
    { id: "remote", icon: "screen_share", label: "Desktop từ xa" },
    { id: "rotation", icon: "screen_rotation", label: "Khoá xoay" },
    { id: "osk", icon: "keyboard", label: "Bàn phím ảo" },
    { id: "a11y", icon: "accessibility_new", label: "Trợ năng" }, { id: "hotspot", icon: "wifi_tethering", label: "Điểm phát Wi-Fi" },
    { id: "nightlight", icon: "nightlight", label: "Ánh sáng đêm" }, { id: "dnd", icon: "do_not_disturb_on", label: "Không làm phiền" },
    { id: "caffeine", icon: "coffee", label: "Giữ màn hình sáng" }, { id: "game", icon: "sports_esports", label: "Chơi game" },
    { id: "couch", icon: "weekend", label: "Chế độ sofa" },   // 6.151: the gamepad menu (else only a pad combo / IPC)
    { id: "focus", icon: "center_focus_strong", label: "Tập trung" }, { id: "power", icon: "bolt", label: "Năng lượng" },
    { id: "theme", icon: "dark_mode", label: "Sáng / tối" }, { id: "updates", icon: "system_update", label: "Cập nhật" },
    { id: "colorpick", icon: "colorize", label: "Lấy màu" }, { id: "record", icon: "screen_record", label: "Quay màn hình" },
    { id: "recpause", icon: "pause_circle", label: "Tạm dừng quay" }, { id: "recdiscard", icon: "delete", label: "Huỷ bản ghi" },
    { id: "region", icon: "crop_free", label: "Quay một vùng" }, { id: "replay", icon: "replay", label: "Ghi lại liên tục" },
    { id: "printers", icon: "print", label: "Máy in" }   // 6.68
];

function _list(v) { return Array.isArray(v) ? v.filter(x => typeof x === "string") : []; }

function _full(c, ids) {
    const out = [];
    for (const id of _list(c && c.order)) if (ids.indexOf(id) >= 0 && out.indexOf(id) < 0) out.push(id);
    for (const id of ids) if (out.indexOf(id) < 0) out.push(id);
    return out;
}
function order(c, ids) {
    const hidden = _list(c && c.hidden);
    return _full(c, ids).filter(id => hidden.indexOf(id) < 0);
}
function all(c, ids) {
    const hidden = _list(c && c.hidden);
    return _full(c, ids).map(id => ({ id, hidden: hidden.indexOf(id) >= 0 }));
}
function move(c, ids, id, dir) {
    const o = _full(c, ids), i = o.indexOf(id), j = i + dir;
    if (i >= 0 && j >= 0 && j < o.length) { o[i] = o[j]; o[j] = id; }
    return { order: o, hidden: _list(c && c.hidden) };
}
function toggle(c, id) {
    const h = _list(c && c.hidden);
    return { order: _list(c && c.order), hidden: h.indexOf(id) >= 0 ? h.filter(x => x !== id) : h.concat([id]) };
}

if (typeof module !== "undefined") module.exports = { TILES, order, all, move, toggle };
