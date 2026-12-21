const LANGS = ["en_US.UTF-8", "vi_VN.UTF-8", "zh_CN.UTF-8"];
const LOCALE_RE = /^[a-z]{2,3}_[A-Z]{2}\.UTF-8$/;
const KEYMAP_RE = /^[A-Za-z0-9_-]{1,32}$/;
const SERVICES = [
    { unit: "bluetooth.service", name: "Bluetooth", icon: "bluetooth" },
    { unit: "power-profiles-daemon.service", name: "Chế độ năng lượng", icon: "bolt" },
    { unit: "cups.socket", name: "In ấn (CUPS)", icon: "print" },
    { unit: "avahi-daemon.service", name: "Tìm thiết bị trong mạng (Avahi)", icon: "lan" },
    { unit: "sshd.service", name: "Đăng nhập từ xa (SSH)", icon: "terminal" }
];

function parseStatus(text) {
    const t = String(text || "");
    const g = re => { const m = re.exec(t); return m ? m[1].trim() : ""; };
    return { lang: g(/System Locale:\s*(?:[A-Z_]+=\S+\s+)*?LANG=(\S+)/), keymap: g(/VC Keymap:\s*(\S+)/), x11: g(/X11 Layout:\s*(\S+)/) };
}
function locales(text) { return String(text || "").split("\n").map(l => l.trim()).filter(l => LOCALE_RE.test(l)); }

function setLocaleArgv(loc, generated) { return LOCALE_RE.test(String(loc)) && (generated || []).indexOf(loc) >= 0 ? ["localectl", "set-locale", "LANG=" + loc] : null; }
function genLocaleArgv(loc) {
    if (LANGS.indexOf(loc) < 0) return null;
    const line = loc + " UTF-8";
    return ["sudo", "sh", "-c", 'sed -i "s/^#[[:space:]]*\\($1\\)/\\1/" /etc/locale.gen && { grep -qx "$1" /etc/locale.gen || echo "$1" >> /etc/locale.gen; } && locale-gen', "sh", line];
}
function keymapArgv(k) { return KEYMAP_RE.test(String(k)) ? ["localectl", "set-keymap", "--no-convert", k] : null; }

function secureBoot(text) {
    const t = String(text || "");
    const v = k => { const m = new RegExp("^" + k + " ([0-9]+)$", "m").exec(t); return m ? Number(m[1]) : -1; };
    return { uefi: /^uefi$/m.test(t), on: v("SecureBoot") === 1, setup: v("SetupMode") === 1, known: v("SecureBoot") >= 0 };
}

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
