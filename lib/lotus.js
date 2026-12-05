// The Lotus Vietnamese input method (fcitx5-lotus 7.x): every option of conf/lotus.conf, grouped as
// Settings → Bàn phím & chuột → Bộ gõ shows them, with the engine's own values (from fcitx5's
// GetConfig of "fcitx://config/addon/lotus"), plus its list files (macros, custom keymap, app rules).
// Labels are Vietnamese (translated through I18n in the UI).

const MODES = [
    { value: "OFF", label: "Tắt tiếng Việt" },
    { value: "Uinput (Smooth)", label: "Mượt (khuyên dùng)" },
    { value: "Uinput (Super Smooth)", label: "Siêu mượt" },
    { value: "Surrounding Text", label: "Theo văn bản xung quanh" },
    { value: "Preedit", label: "Gạch chân (preedit)" },
    { value: "Emoji Picker", label: "Chọn emoji" }
];
const WHERE = [{ value: "Disabled", label: "Tắt" }, { value: "Non-Start", label: "Không ở đầu từ" }, { value: "Everywhere", label: "Mọi chỗ" }];

// kinds: enum (values), bool, int (min, max, unit), text, key (a key name), keys (fcitx key list)
const GROUPS = [
    { id: "general", label: "Chung", icon: "tune", options: [
        { key: "InputMethod", kind: "enum", def: "Telex", label: "Kiểu gõ",
          values: ["Telex", "VNI", "Telex + VNI", "Telex + VNI + VIQR", "VIQR", "Microsoft layout", "VNI Bàn phím tiếng Pháp", "Custom"]
              .map(v => ({ value: v, label: ({ "Microsoft layout": "Microsoft", "Custom": "Tự đặt (Keymap)" })[v] ?? v })) },
        { key: "Mode", kind: "enum", def: "Uinput (Smooth)", label: "Cách gửi chữ vào ứng dụng", desc: "Mượt hợp với hầu hết ứng dụng; gạch chân (preedit) an toàn nhất nhưng chữ đang gõ có gạch dưới", values: MODES },
        { key: "OutputCharset", kind: "enum", def: "Unicode", label: "Bảng mã",
          values: ["Unicode", "Unicode tổ hợp", "UTF-8", "TCVN3 (ABC)", "VNI Windows", "VISCII", "VPS", "VIQR", "BKHCM 1", "BKHCM 2", "Vietware Full", "Vietware X",
                   "Windows 1258 codepage", "NCR Decimal", "NCR Hex", "Unicode C string Decimal", "Unicode C string Hex"].map(v => ({ value: v, label: v })) },
        { key: "W2U", kind: "enum", def: "Non-Start", label: "Gõ w thành ư", values: WHERE },
        { key: "BracketTransform", kind: "enum", def: "Disabled", label: "Gõ [ ] { } thành ơ ư Ơ Ư", values: WHERE },
        { key: "PreferVirtualKeyboard", kind: "bool", def: "True", label: "Ưu tiên gửi phím qua hệ thống khi có thể" },
        { key: "UseLotusIcons", kind: "bool", def: "False", label: "Dùng icon trạng thái của Lotus" },
        { key: "IconTheme", kind: "enum", def: "Auto", label: "Màu icon", values: [{ value: "Auto", label: "Tự động" }, { value: "Light", label: "Sáng" }, { value: "Dark", label: "Tối" }] }
    ] },
    { id: "typing", label: "Gõ", icon: "edit_note", options: [
        { key: "SpellCheck", kind: "bool", def: "True", label: "Kiểm tra chính tả theo từ điển" },
        { key: "AutoNonVnRestore", kind: "bool", def: "True", label: "Tự khôi phục từ không phải tiếng Việt" },
        { key: "DdFreeStyle", kind: "bool", def: "True", label: "Cho dd thành đ khi đang tự khôi phục từ" },
        { key: "ModernStyle", kind: "bool", def: "True", label: "Đặt dấu kiểu mới (oà, uý)" },
        { key: "FreeMarking", kind: "bool", def: "True", label: "Gõ dấu tự do (dấu ở cuối từ)" },
        { key: "AutoCapitalizeAfterPunctuation", kind: "bool", def: "False", label: "Tự viết hoa sau dấu chấm câu (. ! ? Enter)" },
        { key: "DoubleSpaceToPeriod", kind: "bool", def: "False", label: "Hai lần cách thành dấu chấm" },
        { key: "DoubleHyphenToEmDash", kind: "bool", def: "False", label: "Hai gạch nối thành gạch dài (—)" },
        { key: "EnableDictionary", kind: "bool", def: "False", label: "Dùng từ điển riêng", desc: "Danh sách từ sửa trong Lotus Settings" },
        { key: "DefaultCommitInterval", kind: "int", def: "20", min: 0, max: 200, unit: " ms", label: "Khoảng cách giữa các chữ gửi đi" },
        { key: "DefaultBackspaceInterval", kind: "int", def: "5", min: 0, max: 100, unit: " ms", label: "Khoảng cách giữa các lần xoá lùi" },
        { key: "DefaultPostDelay", kind: "int", def: "10", min: 0, max: 200, unit: " ms", label: "Chờ sau khi gửi" }
    ] },
    { id: "keys", label: "Phím tắt", icon: "keyboard_command_key", options: [
        { key: "ModeMenuKey", kind: "keys", def: "grave", label: "Phím mở menu chế độ" },
        { key: "CycleModeKey", kind: "keys", def: "", label: "Phím đổi chế độ lần lượt" },
        { key: "ModeOrder", kind: "text", def: "Smooth,SurroundingText,Preedit,Emoji,Off,SuperSmooth,Default", label: "Thứ tự chế độ trong menu" },
        { key: "ShowModeSmooth", kind: "bool", def: "True", label: "Hiện: Mượt", pair: "ShortcutSmooth" },
        { key: "ShortcutSmooth", kind: "key", def: "1", label: "Phím tắt: Mượt", hidden: true },
        { key: "ShowModeSuperSmooth", kind: "bool", def: "True", label: "Hiện: Siêu mượt", pair: "ShortcutSuperSmooth" },
        { key: "ShortcutSuperSmooth", kind: "key", def: "a", label: "Phím tắt: Siêu mượt", hidden: true },
        { key: "ShowModeSurroundingText", kind: "bool", def: "True", label: "Hiện: Theo văn bản xung quanh", pair: "ShortcutSurroundingText" },
        { key: "ShortcutSurroundingText", kind: "key", def: "4", label: "Phím tắt: Theo văn bản xung quanh", hidden: true },
        { key: "ShowModePreedit", kind: "bool", def: "True", label: "Hiện: Gạch chân (preedit)", pair: "ShortcutPreedit" },
        { key: "ShortcutPreedit", kind: "key", def: "q", label: "Phím tắt: Gạch chân", hidden: true },
        { key: "ShowModeEmoji", kind: "bool", def: "True", label: "Hiện: Chọn emoji", pair: "ShortcutEmoji" },
        { key: "ShortcutEmoji", kind: "key", def: "w", label: "Phím tắt: Chọn emoji", hidden: true },
        { key: "ShowModeOff", kind: "bool", def: "True", label: "Hiện: Tắt tiếng Việt", pair: "ShortcutOff" },
        { key: "ShortcutOff", kind: "key", def: "e", label: "Phím tắt: Tắt tiếng Việt", hidden: true },
        { key: "ShowModeDefault", kind: "bool", def: "True", label: "Hiện: Gõ mặc định", pair: "ShortcutDefault" },
        { key: "ShortcutDefault", kind: "key", def: "r", label: "Phím tắt: Gõ mặc định", hidden: true }
    ] },
    { id: "apps", label: "Ứng dụng", icon: "apps", options: [] },
    { id: "macro", label: "Gõ tắt", icon: "short_text", options: [
        { key: "EnableMacro", kind: "bool", def: "True", label: "Bật gõ tắt" },
        { key: "CapitalizeMacro", kind: "bool", def: "True", label: "Viết hoa theo chữ gõ tắt" },
        { key: "EnableMacroInOffMode", kind: "bool", def: "False", label: "Gõ tắt cả khi tắt tiếng Việt" },
        { key: "MacroSkipTriggerModifier", kind: "enum", def: "Disabled", label: "Phím bỏ qua gõ tắt cho từ kế tiếp",
          values: [{ value: "Disabled", label: "Không" }, { value: "Shift", label: "Shift" }, { value: "Ctrl", label: "Ctrl" }, { value: "Alt", label: "Alt" }] },
        { key: "TimeFormat", kind: "enum", def: "%H:%M", label: "Dạng giờ ($TIME trong gõ tắt)",
          values: [{ value: "%H:%M", label: "14:05" }, { value: "%H:%M:%S", label: "14:05:09" }, { value: "%I:%M:%S %p", label: "02:05:09 PM" }, { value: "%I:%M %p", label: "02:05 PM" }] },
        { key: "DateFormat", kind: "enum", def: "%d/%m/%Y", label: "Dạng ngày ($DATE trong gõ tắt)",
          values: [{ value: "%d/%m/%Y", label: "31/12/2026" }, { value: "%m/%d/%Y", label: "12/31/2026" }, { value: "%Y-%m-%d", label: "2026-12-31" }, { value: "%d/%m/%y", label: "31/12/26" }, { value: "%y-%m-%d", label: "26-12-31" }] }
    ] },
    { id: "keymap", label: "Keymap", icon: "keyboard", options: [
        { key: "EnableCustomKeymap", kind: "bool", def: "False", label: "Dùng bảng phím riêng" }
    ] }
];

// the list files next to lotus.conf (fcitx5's own list sections: [Name/0], [Name/1] …)
const LISTS = {
    macro: { file: "lotus-macro-table.conf", name: "Macro", fields: ["Key", "Value"] },
    keymap: { file: "lotus-custom-keymap.conf", name: "CustomKeymap", fields: ["Key", "Value"] },
    apps: { file: "lotus-app-rules.conf", name: "Rules", fields: ["App", "Mode", "CommitInterval", "BackspaceInterval", "PostDelay"] }
};

function _unq(v) {
    v = String(v).trim();
    if (v.length >= 2 && v[0] === '"' && v[v.length - 1] === '"') v = v.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    return v;
}
function _q(v) {
    v = String(v);
    return /[\s"\\]/.test(v) ? '"' + v.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"' : v;
}
function readList(text, name) {
    const out = {};
    let cur = null;
    for (const line of String(text || "").split("\n")) {
        const s = /^\s*\[([^\]]+)\]\s*$/.exec(line);
        if (s) {
            const m = new RegExp("^" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "/(\\d+)$").exec(s[1]);
            cur = m ? (out[m[1]] = out[m[1]] || {}) : null;
            continue;
        }
        if (!cur || /^\s*#/.test(line)) continue;
        const i = line.indexOf("=");
        if (i > 0) cur[line.slice(0, i).trim()] = _unq(line.slice(i + 1));
    }
    return Object.keys(out).map(Number).sort((a, b) => a - b).map(k => out[k]);
}
function writeList(name, items) {
    const lines = ["[" + name + "]", ""];
    items.forEach((it, i) => {
        lines.push("[" + name + "/" + i + "]");
        for (const k of Object.keys(it)) lines.push(k + "=" + _q(it[k]));
        lines.push("");
    });
    return lines.join("\n");
}

if (typeof module !== "undefined") module.exports = { MODES, GROUPS, LISTS, readList, writeList };
