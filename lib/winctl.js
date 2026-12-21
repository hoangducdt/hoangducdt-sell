const ORDER = ["maximize", "float", "fullscreen", "close"];
const DEFAULTS = { maximize: false, float: true, fullscreen: true, close: true };

function buttons(cfg) {
    const c = cfg && typeof cfg === "object" ? cfg : {};
    return ORDER.filter(id => (typeof c[id] === "boolean" ? c[id] : DEFAULTS[id]));
}

function argv(btn, id) {
    if (id === undefined || id === null || ORDER.indexOf(btn) < 0) return [];
    if (btn === "maximize") return ["maximize-column"];
    const name = { close: "close-window", fullscreen: "fullscreen-window", float: "toggle-window-floating" }[btn];
    return [name, "--id", String(id)];
}

function on(btn, w, full) {
    if (btn === "float") return !!(w && w.is_floating);
    if (btn === "fullscreen") return !!full;
    return false;
}

function icon(btn, w, full) {
    if (btn === "float") return on(btn, w, full) ? "view_column" : "picture_in_picture";
    if (btn === "fullscreen") return full ? "fullscreen_exit" : "fullscreen";
    if (btn === "maximize") return "width_full";
    return "close";
}

if (typeof module !== "undefined") module.exports = { ORDER, DEFAULTS, buttons, argv, on, icon };
