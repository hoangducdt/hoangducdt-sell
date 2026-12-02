// logind signals for the lock screen, read from `gdbus monitor --system --dest org.freedesktop.login1`:
// `loginctl lock-session` (Session.Lock on our session) and suspend (PrepareForSleep true) lock;
// Session.Unlock is ignored on purpose — only the password unlocks.

function sessionPath(gdbusOut) {
    const m = /objectpath '([^']+)'/.exec(String(gdbusOut || ""));
    return m ? m[1] : "";
}

function signal(line, mySession) {
    const m = /^(\S+): org\.freedesktop\.login1\.(\w+)\.(\w+) \((.*)\)\s*$/.exec(String(line || "").trim());
    if (!m) return null;
    const [, path, iface, member, args] = m;
    if (iface === "Session" && member === "Lock") return mySession && path === mySession ? "lock" : null;
    if (iface === "Manager" && member === "PrepareForSleep") return /^true/.test(args.trim()) ? "sleep" : "wake";
    return null;
}

// Sleep delay inhibitor: held while unlocked; on a sleep signal the lock goes up and the
// inhibitor is let go once the compositor confirms the lock ("secured") or a fallback timer runs
// out ("timeout"); taken again on wake or when the monitor restarts (a missed wake).
var SLEEP0 = { pending: false, released: false };
function sleepStep(s, ev) {
    s = s || SLEEP0;
    if (ev === "sleep") return { pending: true, released: false };
    if (ev === "secured" || ev === "timeout") return s.pending ? { pending: false, released: true } : s;
    if (ev === "wake" || ev === "restart") return SLEEP0;
    return s;
}
function holdInhibitor(s, lockBeforeSleep) { return !!lockBeforeSleep && !(s || SLEEP0).released; }

if (typeof module !== "undefined") module.exports = { sessionPath, signal, SLEEP0, sleepStep, holdInhibitor };
