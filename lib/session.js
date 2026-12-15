// Two-step confirmation for power actions. A confirm must come at least MIN_GAP ms
// after arming (defeats double-clicks and key auto-repeat) and within ARM_TIMEOUT.

const MIN_GAP = 500;
const ARM_TIMEOUT = 4000;

function initial() {
    return { armed: "", armedAt: 0 };
}

// Returns { state, action } — action is the id to run, or null.
function press(state, id, now, isAutoRepeat) {
    if (isAutoRepeat) return { state, action: null };
    if (state.armed === id) {
        const dt = now - state.armedAt;
        if (dt < MIN_GAP) return { state, action: null };
        if (dt <= ARM_TIMEOUT) return { state: initial(), action: id };
    }
    return { state: { armed: id, armedAt: now }, action: null };
}

// Extra power actions (6.13). CAPS_SH (run by sh) prints what logind allows (Can… → yes | no | challenge | na)
// and, after "--entries", the boot loader's entries (systemd-boot and loaders that tell logind).
const CAPS_SH = 'for m in CanHibernate CanHybridSleep CanRebootToFirmwareSetup; do printf "%s=" "$m"; ' +
    'busctl call org.freedesktop.login1 /org/freedesktop/login1 org.freedesktop.login1.Manager "$m" 2>/dev/null || echo; done; ' +
    'echo --entries; systemctl reboot --boot-loader-entry=help 2>/dev/null';
function parseCaps(text) {
    const out = { hibernate: false, hybridSleep: false, firmware: false, entries: [] };
    const keys = { CanHibernate: "hibernate", CanHybridSleep: "hybridSleep", CanRebootToFirmwareSetup: "firmware" };
    let entries = false;
    for (const raw of String(text || "").split("\n")) {
        const l = raw.trim();
        if (l === "--entries") { entries = true; continue; }
        if (entries) { if (/^[A-Za-z0-9@._+-]+$/.test(l)) out.entries.push(l); continue; }
        const m = /^(\w+)=s "(\w+)"$/.exec(l);
        if (m && keys[m[1]]) out[keys[m[1]]] = m[2] === "yes" || m[2] === "challenge";
    }
    return out;
}
const AUTO = { "auto-windows": "Windows", "auto-osx": "macOS", "auto-efi-shell": "EFI Shell", "auto-efi-default": "EFI" };
// → [{ id, cmd, name? }] (labels: services/Session.qml). The firmware entry is the firmware action.
function extraActions(caps) {
    const c = caps || {};
    const a = [];
    if (c.hibernate) a.push({ id: "hibernate", cmd: ["systemctl", "hibernate"] });
    if (c.hybridSleep) a.push({ id: "hybrid", cmd: ["systemctl", "hybrid-sleep"] });
    if (c.firmware) a.push({ id: "firmware", cmd: ["systemctl", "reboot", "--firmware-setup"] });
    for (const e of c.entries || []) {
        if (e === "auto-reboot-to-firmware-setup") continue;
        a.push({ id: "boot:" + e, name: AUTO[e] || e.replace(/\.conf$/, ""), cmd: ["systemctl", "reboot", "--boot-loader-entry=" + e] });
    }
    return a;
}

if (typeof module !== "undefined") module.exports = { CAPS_SH, parseCaps, extraActions, MIN_GAP, ARM_TIMEOUT, initial, press };
