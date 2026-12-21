function level(p) {
    const v = Number(p);
    if (!isFinite(v)) return 0;
    return v > 1 ? v / 100 : v;
}

function icon(l, charging) {
    if (charging) {
        const steps = [20, 30, 50, 60, 80, 90, "full"];
        const i = l >= 0.98 ? 6 : Math.min(5, Math.max(0, Math.floor(l * 7 - 1)));
        return steps[i] === "full" ? "battery_charging_full" : "battery_charging_" + steps[i];
    }
    if (l >= 0.9) return "battery_full";
    if (l < 0.07) return "battery_alert";
    return "battery_" + Math.max(1, Math.min(6, Math.round(l * 7))) + "_bar";
}

function warn(prev, cur, charging) {
    if (charging || prev < 0) return null;
    if (prev > 0.05 && cur <= 0.05) return "critical";
    if (prev > 0.15 && cur <= 0.15) return "low";
    return null;
}

function eta(sec) {
    const s = Number(sec);
    if (!isFinite(s) || s <= 0) return "";
    const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
    return h > 0 ? h + " g " + (m < 10 ? "0" : "") + m + " ph" : m + " ph";
}

const PERIPHERAL = { Mouse: "mouse", Keyboard: "keyboard", Headset: "headphones", Headphones: "headphones", GamingInput: "sports_esports",
    Phone: "smartphone", Tablet: "tablet", Pen: "stylus", Touchpad: "touchpad_mouse", Speakers: "speaker", Wearable: "watch",
    RemoteControl: "settings_remote", MediaPlayer: "headphones", BluetoothGeneric: "bluetooth" };
function peripherals(devs) {
    const out = [];
    for (const d of devs || []) {
        const ic = PERIPHERAL[d.kind];
        const l = level(d.percentage);
        if (ic && l > 0) out.push({ key: d.key, name: d.name || d.kind, icon: ic, level: l });
    }
    return out;
}
function peripheralWarn(prev, list) {
    const next = {}, out = [];
    for (const p of list || []) {
        const w = warn(prev && prev[p.key] !== undefined ? prev[p.key] : -1, p.level, false);
        if (w) out.push({ name: p.name, level: p.level, kind: w });
        next[p.key] = p.level;
    }
    return { next, warn: out };
}

const UP_DEV = "org.freedesktop.UPower.Device";
function upowerPath(nativePath) {
    const n = String(nativePath || "");
    return /^[A-Za-z0-9_]+$/.test(n) ? "/org/freedesktop/UPower/devices/battery_" + n : "";
}
const CHARGE_PROPS = ["ChargeThresholdSupported", "ChargeThresholdEnabled", "ChargeStartThreshold", "ChargeEndThreshold"];
function chargeReadArgv(path) {
    return ["busctl", "--system", "--json=short", "get-property", "org.freedesktop.UPower", path, UP_DEV].concat(CHARGE_PROPS);
}
function chargeSetArgv(path, on) {
    return ["busctl", "--system", "call", "org.freedesktop.UPower", path, UP_DEV, "EnableChargeThreshold", "b", on ? "true" : "false"];
}
const MAXU = 4294967295;
function parseCharge(text) {
    const v = String(text || "").split("\n").filter(l => l.trim()).map(l => { try { return JSON.parse(l).data; } catch (e) { return undefined; } });
    if (v.length < 4 || typeof v[0] !== "boolean" || typeof v[1] !== "boolean") return null;
    const pct = x => (typeof x === "number" && x >= 0 && x <= 100 && x !== MAXU ? x : null);
    return { supported: v[0], enabled: v[1], start: pct(v[2]), end: pct(v[3]) };
}

if (typeof module !== "undefined") module.exports = { level, icon, warn, eta, peripherals, peripheralWarn, upowerPath, chargeReadArgv, chargeSetArgv, parseCharge };
