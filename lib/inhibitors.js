// logind inhibitors (6.16): who keeps the machine from sleeping / shutting down or the screen from
// going idle. LIST_SH prints "uid=<ours>" and ListInhibitors as busctl JSON (a(ssssuu): what, who,
// why, mode, uid, pid). Only "block" ones on sleep / idle / shutdown count (delays — like the shell's
// own lock-before-sleep — and key handling do not).

const LIST_SH = 'printf "uid=%s\\n" "$(id -u)"; busctl --json=short call org.freedesktop.login1 /org/freedesktop/login1 ' +
    "org.freedesktop.login1.Manager ListInhibitors 2>/dev/null";
const KINDS = ["sleep", "idle", "shutdown"];

function parse(text) {
    const lines = String(text || "").split("\n");
    const uid = Number((/^uid=(\d+)$/.exec(lines[0] || "") || [])[1]);
    let data = [];
    try { data = (JSON.parse(lines.slice(1).join("\n")).data || [])[0] || []; } catch (e) { return []; }
    const out = [];
    for (const row of data) {
        if (!Array.isArray(row) || row[3] !== "block") continue;
        const what = String(row[0] || "").split(":").filter(w => KINDS.indexOf(w) >= 0);
        if (!what.length) continue;
        out.push({ what, who: String(row[1] || ""), why: String(row[2] || ""), pid: Number(row[5]) || 0, mine: Number(row[4]) === uid });
    }
    return out;
}

// ending one: SIGTERM, only to a process of the user's own (never root's)
function endArgv(x) {
    return x && x.mine && x.pid > 1 ? ["kill", "-TERM", String(x.pid)] : null;
}

if (typeof module !== "undefined") module.exports = { LIST_SH, KINDS, parse, endArgv };
