// Greeter strings + clock helper (the theme runs outside the shell, so it carries its own table).
// Language comes from theme.conf.user "language" (the shell's UI language).
.pragma library

var STRINGS = {
    vi: { password: "Mật khẩu", login: "Đăng nhập", failed: "Sai mật khẩu, thử lại", capsLock: "Caps Lock đang bật", session: "Phiên", keyboard: "Bàn phím ảo", suspend: "Ngủ", reboot: "Khởi động lại", powerOff: "Tắt máy", user: "Người dùng", hello: "Xin chào", previewOnly: "Xem trước — không đăng nhập thật (Esc hoặc ✕ để đóng)", am: "SA", pm: "CH" },
    en: { password: "Password", login: "Log in", failed: "Wrong password, try again", capsLock: "Caps Lock is on", session: "Session", keyboard: "Virtual keyboard", suspend: "Sleep", reboot: "Restart", powerOff: "Shut down", user: "User", hello: "Welcome", previewOnly: "Preview — nobody is logged in (Esc or ✕ closes)", am: "AM", pm: "PM" },
    zh: { password: "密码", login: "登录", failed: "密码错误，请重试", capsLock: "大写锁定已开启", session: "会话", keyboard: "虚拟键盘", suspend: "睡眠", reboot: "重启", powerOff: "关机", user: "用户", hello: "欢迎", previewOnly: "预览——不会真正登录（按 Esc 或 ✕ 关闭）", am: "上午", pm: "下午" }
};

function tr(lang, key) {
    var t = STRINGS[lang] || STRINGS.vi;
    return t[key] !== undefined ? t[key] : STRINGS.vi[key];
}

// Qt's "h" is only 12-hour when the pattern also has AP, so the hour is computed here.
function hourText(h, hour12) {
    return hour12 ? String((h + 11) % 12 + 1) : (h < 10 ? "0" : "") + h;
}
