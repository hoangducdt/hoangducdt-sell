// niri binds: read them (Settings → keyboard shortcuts) and build the shell's own bind fragment
// (sell-binds.kdl) from niri/sell.kdl without taking keys the user bound themselves.
// What a shortcut does, in Vietnamese (the key of lib/i18n.js; %1 = the action's argument).
// Shell actions by their IPC call, niri actions by name. A spawn without a description is the
// user's own: no description.
const SHELL = {
    "audio up": "Tăng âm lượng",
    "audio down": "Giảm âm lượng",
    "audio mute": "Tắt/bật tiếng",
    "audio micMute": "Tắt/bật micro",
    "audio nextOutput": "Đầu ra âm thanh tiếp theo",
    "audio prevOutput": "Đầu ra âm thanh trước",
    "brightness up": "Tăng độ sáng",
    "brightness down": "Giảm độ sáng",
    "touchpad toggle": "Bật/tắt touchpad", "osk toggle": "Bật/tắt bàn phím ảo",
    "kbdlight up": "Tăng đèn bàn phím",
    "kbdlight down": "Giảm đèn bàn phím",
    "clipboard toggle": "Lịch sử clipboard",
    "launcher toggle": "Mở/đóng launcher",
    "media next": "Bài tiếp theo",
    "media prev": "Bài trước",
    "media playPause": "Phát / tạm dừng",
    "notifs toggleDnd": "Bật/tắt Không làm phiền",
    "gamehud toggle": "Bật/tắt bảng thông số game",
    "record toggle": "Quay màn hình (bắt đầu/dừng)",
    "record region": "Quay một vùng màn hình",
    "record saveReplay": "Lưu đoạn vừa qua (ghi lại liên tục)",
    "record togglePause": "Tạm dừng / quay tiếp",
    "record discard": "Huỷ bản ghi màn hình (không lưu)",
    "screenshot region": "Chụp một vùng",
    "screenshot screen": "Chụp cả màn hình",
    "screenshot window": "Chụp cửa sổ",
    "session toggle": "Menu nguồn (khoá, đăng xuất, tắt máy…)",
    "lock lock": "Khoá màn hình",
    "a11y orca": "Bật / tắt trình đọc màn hình Orca",
    "window terminal": "Terminal tại thư mục của cửa sổ đang dùng",
    "shell ai": "Mở/đóng AI",
    "shell dashboard": "Mở/đóng dashboard",
    "shell quickactions": "Công cụ nhanh",
    "shell reload": "Nạp lại shell",
    "shell settings": "Mở Settings",
    "shell toggle cheatsheet": "Bảng phím tắt",
    "shell toggle syspanel": "Bảng hệ thống (âm thanh, mạng…)",
    "switcher next": "Chuyển cửa sổ (tới)",
    "switcher prev": "Chuyển cửa sổ (lùi)",
    "wallpaper toggle": "Chọn hình nền"
};
const NIRI = {
    "center-column": "Đưa cột vào giữa",
    "center-visible-columns": "Căn giữa các cột đang thấy",
    "close-window": "Đóng cửa sổ",
    "consume-or-expel-window-left": "Nhập/tách cửa sổ sang trái",
    "consume-or-expel-window-right": "Nhập/tách cửa sổ sang phải",
    "consume-window-into-column": "Nhập cửa sổ bên cạnh vào cột",
    "expand-column-to-available-width": "Kéo cột ra hết chỗ trống",
    "expel-window-from-column": "Tách cửa sổ khỏi cột",
    "focus-column-first": "Đến cột đầu",
    "focus-column-last": "Đến cột cuối",
    "focus-column-left": "Đến cột bên trái",
    "focus-column-right": "Đến cột bên phải",
    "focus-monitor-down": "Đến màn hình bên dưới",
    "focus-monitor-left": "Đến màn hình bên trái",
    "focus-monitor-right": "Đến màn hình bên phải",
    "focus-monitor-up": "Đến màn hình bên trên",
    "focus-window-down": "Đến cửa sổ bên dưới",
    "focus-window-up": "Đến cửa sổ bên trên",
    "focus-window-or-workspace-down": "Đến cửa sổ/workspace bên dưới",
    "focus-window-or-workspace-up": "Đến cửa sổ/workspace bên trên",
    "focus-workspace": "Đến workspace %1",
    "focus-workspace-down": "Đến workspace bên dưới",
    "focus-workspace-previous": "Về workspace trước đó",
    "focus-workspace-up": "Đến workspace bên trên",
    "fullscreen-window": "Toàn màn hình",
    "maximize-column": "Phóng to cột",
    "maximize-window-to-edges": "Phóng to cửa sổ sát mép",
    "move-column-left": "Dời cột sang trái",
    "move-column-right": "Dời cột sang phải",
    "move-column-to-first": "Dời cột lên đầu",
    "move-column-to-last": "Dời cột xuống cuối",
    "move-column-to-monitor-down": "Chuyển cột sang màn hình dưới",
    "move-column-to-monitor-left": "Chuyển cột sang màn hình trái",
    "move-column-to-monitor-right": "Chuyển cột sang màn hình phải",
    "move-column-to-monitor-up": "Chuyển cột sang màn hình trên",
    "move-column-to-workspace": "Chuyển cột sang workspace %1",
    "move-column-to-workspace-down": "Chuyển cột sang workspace dưới",
    "move-column-to-workspace-up": "Chuyển cột sang workspace trên",
    "move-window-down": "Dời cửa sổ xuống",
    "move-window-up": "Dời cửa sổ lên",
    "move-window-to-workspace": "Chuyển cửa sổ sang workspace %1",
    "move-workspace-down": "Dời workspace xuống",
    "move-workspace-up": "Dời workspace lên",
    "power-off-monitors": "Tắt màn hình",
    "quit": "Thoát niri",
    "reset-window-height": "Đặt lại chiều cao cửa sổ",
    "screenshot": "Chụp màn hình (niri)",
    "screenshot-screen": "Chụp cả màn hình (niri)",
    "screenshot-window": "Chụp cửa sổ (niri)",
    "set-column-width": "Độ rộng cột %1",
    "set-window-height": "Chiều cao cửa sổ %1",
    "show-hotkey-overlay": "Hiện bảng phím tắt của niri",
    "switch-focus-between-floating-and-tiling": "Chuyển giữa cửa sổ nổi và xếp",
    "switch-layout": "Đổi kiểu bàn phím",
    "switch-preset-column-width": "Đổi độ rộng cột (lần lượt)",
    "switch-preset-column-width-back": "Đổi độ rộng cột (lùi)",
    "switch-preset-window-height": "Đổi chiều cao cửa sổ (lần lượt)",
    "toggle-column-tabbed-display": "Bật/tắt cột dạng tab",
    "toggle-keyboard-shortcuts-inhibit": "Cho app giữ phím tắt (bật/tắt)",
    "toggle-overview": "Mở/đóng overview",
    "toggle-window-floating": "Bật/tắt cửa sổ nổi",
    "toggle-windowed-fullscreen": "Toàn màn hình trong cửa sổ"
};

// { text, arg }: text = "" when there is no description; a hotkey-overlay-title wins (as written).
function describe(b) {
    if (!b) return { text: "", arg: "", own: false };
    if (b.title) return { text: b.title, arg: "", own: true };
    if (SHELL[b.action]) return { text: SHELL[b.action], arg: "", own: false };
    const m = /^([a-z-]+)\s*(.*)$/.exec(b.body || "");
    if (m && NIRI[m[1]]) return { text: NIRI[m[1]], arg: m[2].replace(/;$/, "").replace(/"/g, "").trim(), own: false };
    return { text: "", arg: "", own: false };
}

// QML passes the parser (Kdl.parse from lib/kdl.js) as the last argument; node requires it.
const _K = (typeof require !== "undefined") ? require("./kdl.js") : null;
function _parser(p) { return p || (_K ? _K.parse : null); }

function _unq(raw) { return /^".*"$/.test(raw || "") ? raw.slice(1, -1).replace(/\\"/g, '"') : raw; }

// Every bind in every `binds { }` block: { key, action, title, raw, props }.
//   action: for `spawn … qs … ipc call X Y` → "X Y"; other spawns → "spawn …"; else the action text
function listBinds(kdl, parse) {
    const s = String(kdl || "");
    const out = [];
    let tree;
    try { tree = _parser(parse)(s); } catch (e) { return out; }
    for (const b of tree) {
        if (b.name !== "binds") continue;
        for (const n of b.children) {
            const body = n.open >= 0 ? s.slice(n.open + 1, n.close).trim().replace(/;\s*$/, "") : "";
            const args = (body.match(/"(?:[^"\\]|\\.)*"/g) || []).map(_unq);
            let action;
            const ipc = args.indexOf("ipc");
            if (/^spawn/.test(body) && ipc >= 0 && args[ipc + 1] === "call") action = args.slice(ipc + 2).join(" ");
            else if (/^spawn-sh/.test(body)) action = "spawn-sh " + args.join(" ");
            else if (/^spawn/.test(body)) action = "spawn " + args.join(" ");
            else action = body;
            const props = {};
            for (const k in n.props) props[k] = _unq(n.props[k]);
            out.push({ key: n.name, action, body, title: props["hotkey-overlay-title"] ?? "", raw: s.slice(n.start, n.end), props, start: n.start });
        }
    }
    return out;
}

// Back-compat: { key, action } for the Settings list.
function parseBinds(kdl, parse) { return listBinds(kdl, parse).map(b => ({ key: b.key, action: b.action })); }

// A key combo in one spelling: modifiers aliased (Mod/Super/Win → mod, Control → ctrl…), sorted,
// lowercase — "Ctrl+Mod+R" and "Mod+Ctrl+r" are the same key.
const _ALIAS = { super: "mod", win: "mod", logo: "mod", control: "ctrl", "iso_level3_shift": "mod5", alt: "alt", shift: "shift", ctrl: "ctrl", mod: "mod" };
function normKey(k) {
    const parts = String(k || "").split("+").map(x => x.trim().toLowerCase()).filter(x => x);
    if (!parts.length) return "";
    const key = parts.pop();
    return parts.map(m => _ALIAS[m] || m).sort().concat([key]).join("+");
}

// The program a bind starts: spawn's first argument, or spawn-sh's first word ("" otherwise).
function bindCommand(b) {
    const body = String(b.body || "");
    if (/^spawn-sh\b/.test(body)) { const m = /"([^"]*)"/.exec(body); return m ? (m[1].trim().split(/\s+/)[0] || "") : ""; }
    if (/^spawn\b/.test(body)) { const m = /"([^"]*)"/.exec(body); return m ? m[1] : ""; }
    return "";
}
// Every program the user's binds start (for checking which are installed).
function commandsOf(userKdl, parse) {
    return listBinds(userKdl, parse).map(bindCommand).filter((c, i, a) => c && a.indexOf(c) === i);
}
// A user bind that doesn't really use its key: its program is gone (opts.missing — e.g. a shell
// that was uninstalled), or it already calls this shell.
function _yields(b, opts) {
    const cmd = bindCommand(b), name = cmd.replace(/^.*\//, "");
    const missing = (opts && opts.missing) || [];
    return (!!cmd && (missing.indexOf(cmd) >= 0 || missing.indexOf(name) >= 0)) || /"qs"\s+"-c"\s+"hoangducdt"/.test(b.body);
}

// sellKdl: niri/sell.kdl · userKdl: the user's config (all files) → { text, applied, skipped }
const _KEY_NAME = /^[A-Za-z0-9_]+(\+[A-Za-z0-9_]+)*$/;
function shellBinds(sellKdl, userKdl, parse, opts) {
    const s = String(sellKdl || "");
    const user = {};
    for (const b of listBinds(userKdl, parse)) user[normKey(b.key)] = b;
    const applied = [], skipped = [], disabled = [], invalid = [], lines = [];
    // 6.53: opts.keys (shortcuts.keys) — "<key in sell.kdl>": "<new key>", or "" to turn it off
    const keys = (opts && opts.keys && typeof opts.keys === "object") ? opts.keys : {};
    for (const b0 of listBinds(s, parse)) {
        let b = b0;
        if (Object.prototype.hasOwnProperty.call(keys, b0.key) && typeof keys[b0.key] === "string") {
            const nk = keys[b0.key].trim();
            if (!nk) { disabled.push(b0.key); continue; }
            // one key name only (Mod+Shift+T): the value is written into the file as is, and one with
            // `{ … }`, `=`, a newline… added a bind of its own (audit 10 R2#2) — dropped, the bind keeps its key
            if (_KEY_NAME.test(nk)) {
                const raw = b0.raw.trim();
                b = Object.assign({}, b0, { key: nk, raw: nk + raw.slice(b0.key.length) });
            } else invalid.push(b0.key);
        }
        const u = user[normKey(b.key)];
        if (u && !_yields(u, opts)) { skipped.push({ key: b.key, action: b.action, userAction: u.action }); continue; }
        applied.push(b.key);
        lines.push("    " + b.raw.trim());
    }
    // everything else in sell.kdl (layer rules…) as is
    let rest = "";
    try {
        for (const n of _parser(parse)(s)) if (n.name !== "binds") rest += "\n" + s.slice(n.start, n.end) + "\n";
    } catch (e) { /* not KDL: no other sections kept */ }
    const head = "// Generated by sell from niri/sell.kdl — keys you bound yourself are left to you.\n"
        + (skipped.length ? "// Skipped (already yours): " + skipped.map(k => k.key).join(", ") + "\n" : "");
    const text = head + (lines.length ? "binds {\n" + lines.join("\n") + "\n}\n" : "") + rest;
    return { text, applied, skipped, disabled, invalid };
}

// ── Cheatsheet overlay (modules/cheatsheet): every bind in force, grouped, searchable ──
// Group names are Vietnamese (the key of lib/i18n.js), listed in display order.
const GROUPS = ["Shell", "Cửa sổ", "Cột cửa sổ", "Workspace", "Màn hình", "Ứng dụng", "Phím đa phương tiện", "Khác"];
function groupOf(b) {
    const body = String(b.body || ""), action = String(b.action || "");
    if (/^XF86/.test(b.key || "")) return "Phím đa phương tiện";
    if (SHELL[action] || /"ipc"\s+"call"/.test(body)) return "Shell";
    if (/^spawn/.test(body) || /^spawn/.test(action)) return "Ứng dụng";
    const name = (/^([a-z-]+)/.exec(body || action) || ["", ""])[1];
    if (/workspace/.test(name)) return "Workspace";
    if (/monitor/.test(name)) return "Màn hình";
    if (/column/.test(name)) return "Cột cửa sổ";
    if (/window|fullscreen|maximize/.test(name)) return "Cửa sổ";
    return "Khác";
}
// shell: listBinds(sell.kdl) · applied: keys the shell really holds (shellBinds().applied) ·
// user: listBinds(user config). → [{ key, group, text, arg, own, command }], groups in GROUPS order
// (config order within one). The user's binds on keys the shell took over are left out.
function sheetItems(shell, applied, user) {
    const taken = (applied || []).map(normKey);
    const item = b => { const d = describe(b); return { key: b.key, group: groupOf(b), text: d.text, arg: d.arg, own: d.own, command: bindCommand(b) }; };
    const all = (shell || []).filter(b => taken.indexOf(normKey(b.key)) >= 0).map(item)
        .concat((user || []).filter(b => taken.indexOf(normKey(b.key)) < 0).map(item));
    return all.map((it, i) => ({ it, i }))
        .sort((a, b) => (GROUPS.indexOf(a.it.group) - GROUPS.indexOf(b.it.group)) || (a.i - b.i))
        .map(x => x.it);
}
function _fold(s) { return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase(); }
// items carry the shown strings (label, groupLabel — translated); every word of q must be found in
// the key, the label or the group (case and diacritics ignored).
function filterSheet(items, q) {
    const words = _fold(q || "").split(/\s+/).filter(w => w);
    if (!words.length) return items;
    return items.filter(it => {
        const hay = _fold(it.key + " " + (it.label || "") + " " + (it.groupLabel || ""));
        return words.every(w => hay.indexOf(w) >= 0);
    });
}

// 6.130: entries of your own (cheatsheet.custom): "Group | Keys | What it does", or "Keys | What" (group
// "Của tôi"); a text may hold "|" itself. Grouped in the order each group first appears; shown as typed.
const CUSTOM_MAX = 300;
function customItems(lines) {
    if (!Array.isArray(lines)) return [];
    const groups = [], by = Object.create(null);
    let n = 0;
    for (const raw of lines) {
        if (n >= CUSTOM_MAX) break;
        const parts = String(raw == null ? "" : raw).split("|").map(x => x.trim());
        if (parts.length < 2) continue;
        const three = parts.length >= 3;
        const group = three ? parts[0] || "Của tôi" : "Của tôi";
        const key = three ? parts[1] : parts[0];
        const text = (three ? parts.slice(2) : parts.slice(1)).join(" | ").trim();
        if (!key || !text) continue;
        if (!by[group]) { by[group] = []; groups.push(group); }
        by[group].push({ key, group, text, arg: "", own: true, custom: true, mine: !three || !parts[0], command: "" });
        n++;
    }
    return groups.reduce((out, g) => out.concat(by[g]), []);
}
if (typeof module !== "undefined") module.exports = { CUSTOM_MAX, customItems, normKey, bindCommand, commandsOf, listBinds, parseBinds, shellBinds, describe, SHELL, NIRI, GROUPS, groupOf, sheetItems, filterSheet };
