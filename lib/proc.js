// A process that runs as long as the shell (a watcher, a daemon, a loop) dies with it: setpriv
// --pdeathsig sends it SIGTERM when the shell goes (reload, crash, `qs kill`) — no orphans left
// holding locks or watching the clipboard twice.
function guarded(cmd) { return ["setpriv", "--pdeathsig", "TERM"].concat(cmd); }

if (typeof module !== "undefined") module.exports = { guarded };
