// 6.124.1: switch user (docs/6.124.1-switch-user.md). The display manager's greeter — SDDM / LightDM
// through their seat's SwitchToGreeter (org.freedesktop.DisplayManager, the seat in $XDG_SEAT_PATH), GDM
// through a transient display — and other users' graphical sessions on this seat (loginctl activate).
// The shell locks first (services/Session.qml).

const SEAT_RE = /^\/org\/freedesktop\/DisplayManager\/Seat[0-9]+$/;
const ID_RE = /^[A-Za-z0-9]+$/;

// prints "me <uid> <seat>", then "seat <path>" | "gdm" | "none", then "--sessions" and loginctl's JSON
const DETECT_SH = 'printf "me %s %s\\n" "$(id -u)" "${XDG_SEAT:-seat0}"; ' +
    'if [ -n "${XDG_SEAT_PATH:-}" ] && busctl --system introspect org.freedesktop.DisplayManager "$XDG_SEAT_PATH" 2>/dev/null | grep -q "^\\.SwitchToGreeter "; then echo "seat $XDG_SEAT_PATH"; ' +
    'elif busctl --system status org.gnome.DisplayManager >/dev/null 2>&1; then echo gdm; else echo none; fi; ' +
    'echo --sessions; loginctl list-sessions --json=short 2>/dev/null';

function parse(text, uid, seat) {
    const out = { method: "none", seatPath: "", sessions: [] };
    const s = String(text || "");
    const cut = s.indexOf("--sessions");
    const head = (cut < 0 ? s : s.slice(0, cut)).split("\n").map(l => l.trim());
    for (const l of head) {
        const me = /^me (\d+) (\S+)$/.exec(l);
        if (me) { if (uid === undefined) uid = Number(me[1]); if (seat === undefined) seat = me[2]; continue; }
        if (l === "gdm") out.method = "gdm";
        const m = /^seat (\S+)$/.exec(l);
        if (m && SEAT_RE.test(m[1])) { out.method = "seat"; out.seatPath = m[1]; }
    }
    if (cut >= 0) {
        let list = [];
        try { list = JSON.parse(s.slice(cut + "--sessions".length)); } catch (e) { list = []; }
        if (Array.isArray(list))
            out.sessions = list.filter(x => x && x.class === "user" && x.seat && x.seat === seat && x.uid !== uid
                                            && ID_RE.test(String(x.session)) && typeof x.user === "string")
                .map(x => ({ id: String(x.session), user: x.user }));
    }
    return out;
}
function available(r) { return !!r && (r.method !== "none" || (r.sessions || []).length > 0); }
function greeterArgv(r) {
    if (r && r.method === "seat" && SEAT_RE.test(r.seatPath || ""))
        return ["busctl", "--system", "call", "org.freedesktop.DisplayManager", r.seatPath, "org.freedesktop.DisplayManager.Seat", "SwitchToGreeter"];
    if (r && r.method === "gdm")
        return ["busctl", "--system", "call", "org.gnome.DisplayManager", "/org/gnome/DisplayManager/LocalDisplayFactory", "org.gnome.DisplayManager.LocalDisplayFactory", "CreateTransientDisplay"];
    return [];
}
function activateArgv(id) { return ID_RE.test(String(id || "")) ? ["loginctl", "activate", String(id)] : []; }

if (typeof module !== "undefined") module.exports = { DETECT_SH, parse, available, greeterArgv, activateArgv };
