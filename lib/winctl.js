// 6.95: buttons for the focused window on the bar (modules/bar/WindowControls.qml, bar module
// "winctl"): float / tile, fullscreen, maximize the column, close. bar.winctl turns each on / off;
// the order is fixed (close last, as on most title bars).
const ORDER = ["maximize", "float", "fullscreen", "close"];
const DEFAULTS = { maximize: false, float: true, fullscreen: true, close: true };

function buttons(cfg) {
    const c = cfg && typeof cfg === "object" ? cfg : {};
    return ORDER.filter(id => (typeof c[id] === "boolean" ? c[id] : DEFAULTS[id]));
}

// the niri action (niri msg action …) for a button on window `id`; maximize-column has no --id
// (it works on the focused column, which holds the focused window)
function argv(btn, id) {
    if (id === undefined || id === null || ORDER.indexOf(btn) < 0) return [];
    if (btn === "maximize") return ["maximize-column"];
    const name = { close: "close-window", fullscreen: "fullscreen-window", float: "toggle-window-floating" }[btn];
    return [name, "--id", String(id)];
}

// lit: the window already floats / fills its screen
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
