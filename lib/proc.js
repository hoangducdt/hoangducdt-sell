// A process that runs as long as the shell (a watcher, a daemon, a loop) dies with it: setpriv
// --pdeathsig sends it SIGTERM when the shell goes (reload, crash, `qs kill`) — no orphans left
// holding locks or watching the clipboard twice.
function guarded(cmd) { return ["setpriv", "--pdeathsig", "TERM"].concat(cmd); }

// A refresh asked while the process is still running isn't lost (setting running = true then is a
// no-op): it is remembered and the process runs once more when it ends — however many asks came
// in meanwhile (audit 3 R1#5). components/RerunProcess.qml.
function ask(running, again) { return running ? { start: false, again: true } : { start: true, again: false }; }
function ended(again) { return { start: !!again, again: false }; }

if (typeof module !== "undefined") module.exports = { guarded, ask, ended };
