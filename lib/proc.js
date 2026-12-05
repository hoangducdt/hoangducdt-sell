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

if (typeof module !== "undefined") module.exports = { guarded, run, haveArgv, present, FOCUSED_OUTPUT_SH, ask, ended };
