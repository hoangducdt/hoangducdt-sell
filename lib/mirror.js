const SCALING = ["fit", "cover"];

function pick(screens, focused, target) {
    if (!screens || screens.length < 2) return null;
    const from = screens.includes(focused) ? focused : screens[0];
    if (!screens.includes(target)) return { from, to: screens.find(s => s !== from) };
    return { from: from === target ? screens.find(s => s !== target) : from, to: target };
}

function argv(screens, from, to, o, title) {
    if (from === to || !screens.includes(from) || !screens.includes(to)) return null;
    return ["wl-mirror", "--title", title, "--scaling", SCALING.includes(o.scaling) ? o.scaling : "fit",
            o.cursor === false ? "--no-show-cursor" : "--show-cursor", "--fullscreen-output", to, from];
}

function covers(win, screen) {
    const size = win && win.layout && win.layout.window_size;
    return !!size && !!screen && size[0] >= screen.width && size[1] >= screen.height;
}

function giveBack(before, windows, workspaces, from, to) {
    const w = windows.find(x => x.id === before), space = w && workspaces.find(s => s.id === w.workspace_id);
    return space && space.output !== to ? ["focus-window", "--id", String(before)] : ["focus-monitor", from];
}

if (typeof module !== "undefined") module.exports = { SCALING, pick, argv, covers, giveBack };
