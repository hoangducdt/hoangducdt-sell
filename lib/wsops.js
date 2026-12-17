// 6.60.1: actions on a workspace from the bar — move it to another place on its screen (drag and
// drop: niri's move-workspace-to-index, whose indexes are those of the focused screen, so that screen
// is focused first), close its windows (asked politely) or kill their processes (SIGKILL).

function moveArgv(output, from, to) {
    if (!output || !(from >= 1) || !(to >= 1) || from === to) return null;
    return ["sh", "-c", 'niri msg action focus-monitor "$1" && niri msg action move-workspace-to-index --reference "$2" "$3"', "sh", String(output), String(from), String(to)];
}

function closeArgv(windows) {
    const ids = (windows || []).map(w => w && w.id).filter(id => Number.isInteger(id));
    return ids.length ? ["sh", "-c", 'for i; do niri msg action close-window --id "$i"; done', "sh"].concat(ids.map(String)) : null;
}

// ownPid: the shell's own process — never killed
function killArgv(windows, ownPid) {
    const pids = [];
    for (const w of windows || []) {
        const p = w && w.pid;
        if (Number.isInteger(p) && p > 1 && p !== ownPid && pids.indexOf(p) < 0) pids.push(p);
    }
    return pids.length ? ["kill", "-KILL"].concat(pids.map(String)) : null;
}

if (typeof module !== "undefined") module.exports = { moveArgv, closeArgv, killArgv };
