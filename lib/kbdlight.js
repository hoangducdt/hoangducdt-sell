// Keyboard backlight (5.47): /sys/class/leds/*::kbd_backlight, written with brightnessctl (no root —
// the device's group / logind seat rules give the user write access, as for the screen backlight).
// Few levels (often 0–3): a key press moves one level, never past the ends.

// "name max current" lines → [{ name, max, cur }] (unreadable / zero-max ones out)
function parse(text) {
    const out = [];
    for (const l of String(text || "").split("\n")) {
        const m = /^(\S*kbd_backlight\S*) (\d+) (\d+)$/.exec(l.trim());
        if (m && +m[2] > 0) out.push({ name: m[1], max: +m[2], cur: Math.min(+m[3], +m[2]) });
    }
    return out;
}

// the level after a press (delta ±1; a large max steps by about a tenth)
function stepLevel(cur, max, delta) {
    const step = max > 10 ? Math.max(1, Math.round(max / 10)) : 1;
    return Math.max(0, Math.min(max, cur + (delta > 0 ? step : -step)));
}

function setArgv(name, level) { return ["brightnessctl", "-q", "-d", String(name), "set", String(level)]; }

const LIST_SH = 'for d in /sys/class/leds/*kbd_backlight*; do [ -r "$d/brightness" ] && echo "${d##*/} $(cat "$d/max_brightness") $(cat "$d/brightness")"; done; true';

if (typeof module !== "undefined") module.exports = { parse, stepLevel, setArgv, LIST_SH };
