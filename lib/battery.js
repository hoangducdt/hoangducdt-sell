// Laptop battery (UPower display device) for the bar module and the low-battery warnings.

// UPower's percentage as 0–1 (Quickshell versions differ: 0–1 or 0–100)
function level(p) {
    const v = Number(p);
    if (!isFinite(v)) return 0;
    return v > 1 ? v / 100 : v;
}

// A Material Symbols battery icon for the level (0–1)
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

// The warning to give when the level goes from `prev` to `cur` (0–1; prev < 0 = first reading):
// "critical" crossing 5 %, "low" crossing 15 %, else null. Never while charging.
function warn(prev, cur, charging) {
    if (charging || prev < 0) return null;
    if (prev > 0.05 && cur <= 0.05) return "critical";
    if (prev > 0.15 && cur <= 0.15) return "low";
    return null;
}

// Seconds left → "2 g 05 ph" / "45 ph" ("" when unknown)
function eta(sec) {
    const s = Number(sec);
    if (!isFinite(s) || s <= 0) return "";
    const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
    return h > 0 ? h + " g " + (m < 10 ? "0" : "") + m + " ph" : m + " ph";
}

// ── Peripherals (UPower devices: mouse, keyboard, headset…) ──
// kind = UPowerDeviceType.toString(type); only these, each with its icon
const PERIPHERAL = { Mouse: "mouse", Keyboard: "keyboard", Headset: "headphones", Headphones: "headphones", GamingInput: "sports_esports",
    Phone: "smartphone", Tablet: "tablet", Pen: "stylus", Touchpad: "touchpad_mouse", Speakers: "speaker", Wearable: "watch",
    RemoteControl: "settings_remote", MediaPlayer: "headphones", BluetoothGeneric: "bluetooth" };
// devs: [{ key (native path), kind, name, percentage }] → those with a level, { key, name, icon, level 0–1 }
function peripherals(devs) {
    const out = [];
    for (const d of devs || []) {
        const ic = PERIPHERAL[d.kind];
        const l = level(d.percentage);
        if (ic && l > 0) out.push({ key: d.key, name: d.name || d.kind, icon: ic, level: l });
    }
    return out;
}
// prev: { key: last level } → { next, warn: [{ name, level, kind: low | critical }] }: once per crossing
// (lib warn), a device's first reading never warns, one that went away is forgotten
function peripheralWarn(prev, list) {
    const next = {}, out = [];
    for (const p of list || []) {
        const w = warn(prev && prev[p.key] !== undefined ? prev[p.key] : -1, p.level, false);
        if (w) out.push({ name: p.name, level: p.level, kind: w });
        next[p.key] = p.level;
    }
    return { next, warn: out };
}

// Charge limit (5.48) through UPower (≥ 1.90: EnableChargeThreshold; its own polkit rule — no helper
// of ours, nothing written to sysfs by the shell). The thresholds are UPower's / the firmware's.
const UP_DEV = "org.freedesktop.UPower.Device";
// UPower's object path for a battery's native path ("BAT0" → …/devices/battery_BAT0); "" when unsafe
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
// busctl --json=short: one {"type","data"} line per property → { supported, enabled, start, end } or null
const MAXU = 4294967295;
function parseCharge(text) {
    const v = String(text || "").split("\n").filter(l => l.trim()).map(l => { try { return JSON.parse(l).data; } catch (e) { return undefined; } });
    if (v.length < 4 || typeof v[0] !== "boolean" || typeof v[1] !== "boolean") return null;
    const pct = x => (typeof x === "number" && x >= 0 && x <= 100 && x !== MAXU ? x : null);
    return { supported: v[0], enabled: v[1], start: pct(v[2]), end: pct(v[3]) };
}

if (typeof module !== "undefined") module.exports = { level, icon, warn, eta, peripherals, peripheralWarn, upowerPath, chargeReadArgv, chargeSetArgv, parseCharge };
