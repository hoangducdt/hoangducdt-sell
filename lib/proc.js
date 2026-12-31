function guarded(cmd) { return ["setpriv", "--pdeathsig", "TERM"].concat(cmd); }

function run(cmd) { return ["sh", "-c", 'exec "$@"', "sh"].concat(cmd); }

function haveArgv(cmds) { return ["sh", "-c", 'for c; do command -v -- "$c" >/dev/null 2>&1 && printf "%s\\n" "$c"; done; :', "sh"].concat(cmds); }
const HELPER_SH = 'out=$(bash "$1") || { printf "%s\\n" "$out" 1>&2; [ -x "$2" ] || exit 4; }; shift; exec "$@"';
function helperArgv(build, bin, args) { return ["sh", "-c", HELPER_SH, "sh", String(build), String(bin)].concat(args || []); }
function binDir(env, home) { const d = String(env || ""); return d.charAt(0) === "/" ? d : home + "/.local/bin"; }
function present(text) { const s = {}; for (const l of String(text).split("\n")) if (l) s[l] = true; return s; }

const FOCUSED_OUTPUT_SH = "niri msg --json focused-output 2>/dev/null | python3 -Ic \"import json,sys; print((json.load(sys.stdin) or {}).get('name', ''))\" 2>/dev/null";

function ask(running, again) { return running ? { start: false, again: true } : { start: true, again: false }; }
function ended(again) { return { start: !!again, again: false }; }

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

function quoted(s) { return /^[\w@%+=:,./-]+$/.test(s) ? String(s) : "'" + String(s).replace(/'/g, "'\\''") + "'"; }

const APP = "Hoàng Đức Sell";
function escBody(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
function notifyArgv(summary, body, o) {
    o = o || {};
    const a = ["notify-send", "-a", APP];
    if (o.urgency) a.push("-u", o.urgency);
    if (o.icon) a.push("-i", o.icon);
    if (o.replace !== undefined) { a.push("-p"); if (/^\d+$/.test(o.replace)) a.push("-r", o.replace); }
    for (const x of o.actions || []) a.push("-A", x);
    a.push("--", String(summary));
    if (body) a.push(escBody(body));
    return a;
}

function atomicWriteArgv(file) {
    return ["sh", "-c", 'umask 077; t="$1.tmp.$$"; mkdir -p "$(dirname "$1")" && cat > "$t" && mv -f "$t" "$1" || { rm -f "$t"; exit 1; }', "sh", String(file)];
}

if (typeof module !== "undefined") module.exports = { escBody, quoted, atomicWriteArgv, guarded, run, haveArgv, present, helperArgv, binDir, FOCUSED_OUTPUT_SH, ask, ended, restartPlan, APP, notifyArgv };
