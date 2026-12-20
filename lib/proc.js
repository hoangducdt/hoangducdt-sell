// A process that runs as long as the shell (a watcher, a daemon, a loop) dies with it: setpriv
// --pdeathsig sends it SIGTERM when the shell goes (reload, crash, `qs kill`) — no orphans left
// holding locks or watching the clipboard twice.
function guarded(cmd) { return ["setpriv", "--pdeathsig", "TERM"].concat(cmd); }

// A program that may not be installed, run so that it always ends: in Quickshell 0.3.2 a command that
// cannot start gives only running=false (no exited, no streamFinished) and a callback waiting for its
// output waits for ever; through sh a missing program exits 127 and the streams close (audit 4 R1#L3).
function run(cmd) { return ["sh", "-c", 'exec "$@"', "sh"].concat(cmd); }

// Which of these programs are installed: the argv prints each one found, one per line; present()
// reads that back as a set (audit 4 R1#L6: the one `command -v` loop).
function haveArgv(cmds) { return ["sh", "-c", 'for c; do command -v -- "$c" >/dev/null 2>&1 && printf "%s\\n" "$c"; done; :', "sh"].concat(cmds); }
function present(text) { const s = {}; for (const l of String(text).split("\n")) if (l) s[l] = true; return s; }

// A sh snippet printing the focused output's name (empty when niri doesn't answer) — the one parser
// of `niri msg --json focused-output` (audit 4 R1#L6).
const FOCUSED_OUTPUT_SH = "niri msg --json focused-output 2>/dev/null | python3 -Ic \"import json,sys; print((json.load(sys.stdin) or {}).get('name', ''))\" 2>/dev/null";

// A refresh asked while the process is still running isn't lost (setting running = true then is a
// no-op): it is remembered and the process runs once more when it ends — however many asks came
// in meanwhile (audit 3 R1#5). components/RerunProcess.qml.
function ask(running, again) { return running ? { start: false, again: true } : { start: true, again: false }; }
function ended(again) { return { start: !!again, again: false }; }

// A watcher that died: when to start it again. st = { fails: failures in a row so far, since: when
// this run started (ms) }; now = when it ended. A run that lasted healthyMs counts as a fresh start
// (without that, a watcher restarted a few times over a long session is given up for good — Drives,
// 5.66). The wait grows from base (doubling) up to cap; after max failures in a row: delay -1 (give up).
// → { fails, delay }
function restartPlan(st, now, o) {
    o = o || {};
    const base = o.base > 0 ? o.base : 1000, cap = o.cap > 0 ? o.cap : 30000;
    const max = o.max > 0 ? o.max : Infinity, healthy = o.healthyMs > 0 ? o.healthyMs : 60000;
    const s = st || {};
    let fails = s.fails > 0 ? s.fails : 0;
    if (typeof s.since === "number" && typeof now === "number" && now - s.since >= healthy) fails = 0;
    if (fails >= max) return { fails, delay: -1 };
    return { fails: fails + 1, delay: Math.min(cap, base * Math.pow(2, fails)) };
}

// The shell's notifications, all under one app name (history groups and mute rules go by it — "sell"
// and the product name used to split them): notify-send argv. o: { urgency, icon, actions: ["id=Label"] }.
const APP = "Hoàng Đức Sell";
// The body is rich text (the card shows it as StyledText): escaped here, once, for every caller — a device
// name, an SSID or a file name with "<" or "&" changed how it read (audit 11 R2#5b). The summary is plain text.
function escBody(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
function notifyArgv(summary, body, o) {
    o = o || {};
    const a = ["notify-send", "-a", APP];
    if (o.urgency) a.push("-u", o.urgency);
    if (o.icon) a.push("-i", o.icon);
    for (const x of o.actions || []) a.push("-A", x);
    a.push("--", String(summary));
    if (body) a.push(escBody(body));
    return a;
}

// argv writing stdin to `file` whole or not at all (a temp file per writer, then mv — two writers at
// once never share one), readable by the user only (umask 077), its folder made; on a failure the temp
// file is removed and the exit is 1. The one atomic write of stdin the services share (audit 10 R1#13).
function atomicWriteArgv(file) {
    return ["sh", "-c", 'umask 077; t="$1.tmp.$$"; mkdir -p "$(dirname "$1")" && cat > "$t" && mv -f "$t" "$1" || { rm -f "$t"; exit 1; }', "sh", String(file)];
}
if (typeof module !== "undefined") module.exports = { escBody, atomicWriteArgv, guarded, run, haveArgv, present, FOCUSED_OUTPUT_SH, ask, ended, restartPlan, APP, notifyArgv };
