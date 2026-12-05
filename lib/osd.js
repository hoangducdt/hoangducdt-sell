// OSD helpers. fcitx5's tray item tooltip names the current input method
// ("Keyboard - English (US)", "Lotus"…) — or just "Input Method" while no text field has focus.
function imLabel(tooltip) {
    const t = String(tooltip || "").trim();
    return /^input method$/i.test(t) ? "" : t.replace(/^Keyboard\s*-\s*/i, "");
}
// a real switch between two named input methods (not startup, focus leaving, or fcitx5 quitting)
function imChanged(last, now) {
    const a = imLabel(last), b = imLabel(now);
    return !!a && !!b && a !== b;
}

if (typeof module !== "undefined") module.exports = { imLabel, imChanged };
