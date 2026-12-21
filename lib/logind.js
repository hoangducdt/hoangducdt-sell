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
