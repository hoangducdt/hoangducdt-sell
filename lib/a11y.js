// 6.30: the quick accessibility menu (system panel). Large text = the shell's font scale and GTK's
// text-scaling-factor together, at least ×1.25; the sizes before are kept and put back when it is off.
const LARGE = 1.25;
function _num(v, d) { const n = parseFloat(v); return isFinite(n) && n > 0 ? n : d; }

// shellScale: appearance.font.scale now; gtkText: `gsettings get … text-scaling-factor` output
function largeOn(shellScale, gtkText) {
    const shell = _num(shellScale, 1), gtk = _num(String(gtkText || "").trim(), 1);
    return { on: true, shell, gtk, set: { shell: Math.max(shell, LARGE), gtk: Math.max(gtk, LARGE) } };
}
function largeOff(saved) {
    const s = saved && typeof saved === "object" ? saved : {};
    return { shell: _num(s.shell, 1), gtk: _num(s.gtk, 1) };
}
function gtkArgv(f) {
    const n = Math.max(0.5, Math.min(3, _num(f, 1)));
    return ["gsettings", "set", "org.gnome.desktop.interface", "text-scaling-factor", String(Math.round(n * 100) / 100)];
}
// { reduceMotion, highContrast, largeText } → ids of what is on
function active(o) {
    const s = o || {};
    return [s.reduceMotion && "motion", s.highContrast && "contrast", s.largeText && "large"].filter(x => x);
}

if (typeof module !== "undefined") module.exports = { LARGE, largeOn, largeOff, gtkArgv, active };
