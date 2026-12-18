// 6.157.11: the system's own settings in Settings → Ngày giờ & khởi động → "Hệ thống": the system language and the
// console keyboard (localectl — systemd-localed asks for authentication itself, through polkit), a language not
// generated yet (locale-gen, in a terminal with sudo: the command in view), Secure Boot's state (read only, from the
// firmware's variables) and a few system services on / off (systemctl --now — polkit asks too). Nothing of ours runs
// as root. services/SysCfg.qml; docs/6.157.11-system.md.

const LANGS = ["en_US.UTF-8", "vi_VN.UTF-8", "zh_CN.UTF-8"];   // the shell's three languages
const LOCALE_RE = /^[a-z]{2,3}_[A-Z]{2}\.UTF-8$/;
const KEYMAP_RE = /^[A-Za-z0-9_-]{1,32}$/;
// the services offered: only these, only when installed (a unit file there)
const SERVICES = [
    { unit: "bluetooth.service", name: "Bluetooth", icon: "bluetooth" },
    { unit: "power-profiles-daemon.service", name: "Chế độ năng lượng (power-profiles-daemon)", icon: "bolt" },
    { unit: "cups.socket", name: "In ấn (CUPS)", icon: "print" },
    { unit: "avahi-daemon.service", name: "Tìm thiết bị trong mạng (Avahi)", icon: "lan" },
    { unit: "sshd.service", name: "Đăng nhập từ xa (SSH)", icon: "terminal" }
];

// `localectl status` → { lang, keymap, x11 }
function parseStatus(text) {
    const t = String(text || "");
    const g = re => { const m = re.exec(t); return m ? m[1].trim() : ""; };
    return { lang: g(/System Locale:\s*(?:[A-Z_]+=\S+\s+)*?LANG=(\S+)/), keymap: g(/VC Keymap:\s*(\S+)/), x11: g(/X11 Layout:\s*(\S+)/) };
}
// `localectl list-locales` → the generated ones (UTF-8)
function locales(text) { return String(text || "").split("\n").map(l => l.trim()).filter(l => LOCALE_RE.test(l)); }

function setLocaleArgv(loc, generated) { return LOCALE_RE.test(String(loc)) && (generated || []).indexOf(loc) >= 0 ? ["localectl", "set-locale", "LANG=" + loc] : null; }
// a language not generated: uncommented in /etc/locale.gen (added when missing), then locale-gen — run with sudo in a
// terminal (the person sees the command); null for anything else than one of the three
function genLocaleArgv(loc) {
    if (LANGS.indexOf(loc) < 0) return null;
    const line = loc + " UTF-8";
    return ["sudo", "sh", "-c", 'sed -i "s/^#[[:space:]]*\\($1\\)/\\1/" /etc/locale.gen && { grep -qx "$1" /etc/locale.gen || echo "$1" >> /etc/locale.gen; } && locale-gen', "sh", line];
}
// the console's keymap only (niri's layout is in Settings → Bàn phím & chuột)
function keymapArgv(k) { return KEYMAP_RE.test(String(k)) ? ["localectl", "set-keymap", "--no-convert", k] : null; }

// "SecureBoot <byte>\nSetupMode <byte>\nuefi" (the reader's lines) → { uefi, on, setup }
function secureBoot(text) {
    const t = String(text || "");
    const v = k => { const m = new RegExp("^" + k + " ([0-9]+)$", "m").exec(t); return m ? Number(m[1]) : -1; };
    return { uefi: /^uefi$/m.test(t), on: v("SecureBoot") === 1, setup: v("SetupMode") === 1, known: v("SecureBoot") >= 0 };
}

// `systemctl show -p Id,LoadState,ActiveState,UnitFileState u1 u2…` (blocks split by a blank line) → { unit: {...} }
function parseServices(text) {
    const out = {};
    for (const block of String(text || "").split(/\n\s*\n/)) {
        const o = {};
        for (const l of block.split("\n")) { const i = l.indexOf("="); if (i > 0) o[l.slice(0, i)] = l.slice(i + 1).trim(); }
        if (o.Id) out[o.Id] = { loaded: o.LoadState === "loaded", active: o.ActiveState === "active", enabled: o.UnitFileState === "enabled" };
    }
    return out;
}
function serviceArgv(unit, on) {
    return SERVICES.some(s => s.unit === unit) ? ["systemctl", on ? "enable" : "disable", "--now", unit] : null;
}

if (typeof module !== "undefined") module.exports = { LANGS, SERVICES, parseStatus, locales, setLocaleArgv, genLocaleArgv, keymapArgv, secureBoot, parseServices, serviceArgv };
