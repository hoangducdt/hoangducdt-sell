// 6.57: the user's own mouse actions on any bar module — config bar.actions.<module id> =
// { left, right, middle, scrollUp, scrollDown }: an sh command each. A slot set replaces what the
// module does with that button / wheel direction; the others stay the module's own.

const SLOTS = ["left", "right", "middle", "scrollUp", "scrollDown"];
const FLAG = { left: 1, right: 2, middle: 4 };   // Qt.LeftButton / RightButton / MiddleButton

function of(all, mod) {
    const spec = all && typeof all === "object" ? all[mod] : null;
    const out = {};
    if (!spec || typeof spec !== "object") return out;
    for (const k of SLOTS) if (typeof spec[k] === "string" && spec[k].trim()) out[k] = spec[k];
    return out;
}

function buttons(spec) {
    let m = 0;
    for (const k in FLAG) if (spec[k]) m |= FLAG[k];
    return m;
}

function hasWheel(spec) { return !!(spec.scrollUp || spec.scrollDown); }

// kind "button": value = the Qt button flag; kind "wheel": value = angleDelta.y (> 0 up)
function command(spec, kind, value) {
    let slot = null;
    if (kind === "button") slot = value === 1 ? "left" : value === 2 ? "right" : value === 4 ? "middle" : null;
    else if (kind === "wheel") slot = value > 0 ? "scrollUp" : value < 0 ? "scrollDown" : null;
    return slot && spec[slot] ? ["sh", "-c", spec[slot]] : null;
}

function set(all, mod, slot, cmd) {
    const out = {};
    for (const k of Object.keys(all || {})) out[k] = Object.assign({}, all[k]);
    const spec = out[mod] || {};
    if (String(cmd || "").trim()) spec[slot] = cmd; else delete spec[slot];
    if (Object.keys(spec).length) out[mod] = spec; else delete out[mod];
    return out;
}

if (typeof module !== "undefined") module.exports = { SLOTS, of, buttons, hasWheel, command, set };
