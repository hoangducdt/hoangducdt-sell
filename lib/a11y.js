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
    return [s.reduceMotion && "motion", s.highContrast && "contrast", s.largeText && "large", s.orca && "orca"].filter(x => x);
}

// ── 6.120: the Orca screen reader ──
const ORCA_KEY = "org.gnome.desktop.a11y.applications screen-reader-enabled";
// prints "<on|off> <the key: true|false> <yes|no installed>"
const ORCA_CHECK = 'r=off; pgrep -x orca >/dev/null && r=on; k=$(gsettings get ' + ORCA_KEY + ' 2>/dev/null); ' +
    'i=no; command -v orca >/dev/null && i=yes; echo "$r ${k:-false} $i"';
function parseOrca(text) {
    const w = String(text || "").trim().split(/\s+/);
    if (w.length !== 3) return { running: false, wanted: false, installed: false };
    return { running: w[0] === "on", wanted: w[1] === "true", installed: w[2] === "yes" };
}
// on: the key set (what GNOME tools read) and orca started in place of any other; off: the key cleared,
// orca asked to quit. Run detached: Orca outlives a shell restart.
function orcaArgv(on) {
    return on ? ["sh", "-c", "gsettings set " + ORCA_KEY + " true; exec orca --replace"]
              : ["sh", "-c", "gsettings set " + ORCA_KEY + " false; orca --quit >/dev/null 2>&1 || pkill -x orca"];
}

if (typeof module !== "undefined") module.exports = { LARGE, largeOn, largeOff, gtkArgv, active, ORCA_CHECK, parseOrca, orcaArgv };
