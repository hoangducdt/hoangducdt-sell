const SLOTS = ["left", "right", "middle", "scrollUp", "scrollDown"];
const FLAG = { left: 1, right: 2, middle: 4 };

function of(all, mod) {
    const spec = all && typeof all === "object" ? all[mod] : null;
    const out = {};
    if (!spec || typeof spec !== "object") return out;
    for (const k of SLOTS) if (typeof spec[k] === "string" && spec[k].trim()) out[k] = spec[k];
    const menu = cleanMenu(spec.menu);
    if (menu.length) out.menu = menu;
    return out;
}
const MENU_MAX = 20;
function cleanMenu(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const e of list) {
        if (!e || typeof e !== "object" || typeof e.cmd !== "string" || !e.cmd.trim()) continue;
        const label = typeof e.label === "string" && e.label.trim() ? e.label.trim() : e.cmd.trim();
        out.push({ label, cmd: e.cmd });
        if (out.length >= MENU_MAX) break;
    }
    return out;
}
function opensMenu(spec, button) { return button === 2 && !spec.right && !!(spec.menu && spec.menu.length); }
function menuArgv(entry) { return entry && typeof entry.cmd === "string" && entry.cmd.trim() ? ["sh", "-c", entry.cmd] : null; }
function setMenu(all, mod, list) {
    const out = {};
    for (const k of Object.keys(all || {})) out[k] = Object.assign({}, all[k]);
    const spec = out[mod] || {};
    const menu = cleanMenu(list);
    if (menu.length) spec.menu = menu; else delete spec.menu;
    if (Object.keys(spec).length) out[mod] = spec; else delete out[mod];
    return out;
}

function buttons(spec) {
    let m = 0;
    for (const k in FLAG) if (spec[k]) m |= FLAG[k];
    if (spec.menu && spec.menu.length) m |= FLAG.right;
    return m;
}

function hasWheel(spec) { return !!(spec.scrollUp || spec.scrollDown); }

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

if (typeof module !== "undefined") module.exports = { SLOTS, MENU_MAX, of, cleanMenu, opensMenu, menuArgv, setMenu, buttons, hasWheel, command, set };
