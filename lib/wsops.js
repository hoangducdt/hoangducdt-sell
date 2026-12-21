function moveArgv(output, from, to) {
    if (!output || !(from >= 1) || !(to >= 1) || from === to) return null;
    return ["sh", "-c", 'niri msg action focus-monitor "$1" && niri msg action move-workspace-to-index --reference "$2" "$3"', "sh", String(output), String(from), String(to)];
}

function closeArgv(windows) {
    const ids = (windows || []).map(w => w && w.id).filter(id => Number.isInteger(id));
    return ids.length ? ["sh", "-c", 'for i; do niri msg action close-window --id "$i"; done', "sh"].concat(ids.map(String)) : null;
}

function killArgv(windows, ownPid) {
    const pids = [];
    for (const w of windows || []) {
        const p = w && w.pid;
        if (Number.isInteger(p) && p > 1 && p !== ownPid && pids.indexOf(p) < 0) pids.push(p);
    }
    return pids.length ? ["kill", "-KILL"].concat(pids.map(String)) : null;
}

function colIndex(win) {
    if (!win || win.is_floating) return 0;
    const pos = win.layout && win.layout.pos_in_scrolling_layout;
    return Array.isArray(pos) && Number.isInteger(pos[0]) && pos[0] >= 1 ? pos[0] : 0;
}

function moveColArgv(winId, to) {
    if (!Number.isInteger(winId) || !Number.isInteger(to) || !(to >= 1)) return null;
    return ["sh", "-c", 'niri msg action focus-window --id "$1" && niri msg action move-column-to-index "$2"', "sh", String(winId), String(to)];
}

if (typeof module !== "undefined") module.exports = { moveArgv, closeArgv, killArgv, colIndex, moveColArgv };
