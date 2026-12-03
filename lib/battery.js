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

if (typeof module !== "undefined") module.exports = { level, icon, warn, eta, peripherals, peripheralWarn };
