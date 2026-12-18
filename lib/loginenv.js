// The login shell's environment for apps the shell launches (roadmap 2.4).
// The shell starts under niri / systemd --user, whose environment lacks what ~/.profile, fish conf.d
// etc. add (PATH entries such as dotnetup's, DOTNET_ROOT…): apps opened from the launcher behaved
// differently from the same command typed in a terminal. LoginEnv.qml runs loginCommand() once,
// parseEnv0() reads its output and envDelta() keeps only what to add to each launch.

const MARKER = "__HDS_LOGINENV__";

// variables the session owns (a login script must not move an app to another display / bus) or that
// only describe the probing shell itself
const SKIP = new Set([
    "PWD", "OLDPWD", "SHLVL", "_", "TERM", "COLUMNS", "LINES", "SHELL_SESSION_ID",
    "WAYLAND_DISPLAY", "DISPLAY", "NIRI_SOCKET", "XDG_RUNTIME_DIR", "XDG_SESSION_ID",
    "XDG_SESSION_TYPE", "XDG_SESSION_CLASS", "XDG_CURRENT_DESKTOP", "XDG_SEAT", "XDG_VTNR",
    "DBUS_SESSION_BUS_ADDRESS", "INVOCATION_ID", "JOURNAL_STREAM", "MANAGERPID", "SYSTEMD_EXEC_PID",
    "NOTIFY_SOCKET", "LISTEN_FDS", "LISTEN_PID", "LISTEN_FDNAMES",
]);

// argv: the user's shell as a login shell, printing the marker (anything a login script prints lands
// before it) then the environment NUL-separated (values may hold newlines)
function loginCommand(shell) {
    return [shell || "/bin/sh", "-l", "-c", `echo ${MARKER}; exec env -0`];
}

function parseEnv0(text) {
    const at = (text ?? "").indexOf(MARKER);
    if (at < 0) return {};
    const env = {};
    for (const rec of text.slice(at + MARKER.length + 1).split("\0")) {
        const eq = rec.indexOf("=");
        if (eq > 0) env[rec.slice(0, eq)] = rec.slice(eq + 1);
    }
    return env;
}

// getCurrent(name) → the shell's own value or null
function envDelta(login, getCurrent) {
    const delta = {};
    for (const [k, v] of Object.entries(login ?? {}))
        if (!SKIP.has(k) && getCurrent(k) !== v) delta[k] = v;
    return delta;
}

// A launch uses the environment as read readAt (ms, 0 = never) when that is under a minute old and no read
// is under way; else it waits for a new read (a login script changed meanwhile: the dot installer's
// fish conf.d/dotnet.fish), at most LAUNCH_WAIT ms — then with what it has
const MAX_AGE = 60000, LAUNCH_WAIT = 2500;
function launchNow(readAt, now, reading) {
    return !reading && readAt > 0 && now - readAt < MAX_AGE;
}

// The environment of a launch: the login delta plus the Game HUD's FPS layer switch. niri's
// `environment { SELL_FPS "1" }` (layerMode all) reaches only what niri spawns after the change — not
// a shell already running, so not Steam opened from the launcher, so not its games (5.72.4). fpsAll:
// layerMode all is on; inherited: SELL_FPS of the shell itself — "1" left from before turning it off
// becomes "0" (the loader enables the layer only on "1"; a Steam launch option still sets it per game)
function launchEnv(delta, fpsAll, inherited) {
    const env = Object.assign({}, delta);
    if (fpsAll) env.SELL_FPS = "1";
    else if (inherited === "1") env.SELL_FPS = "0";
    return env;
}

if (typeof module !== "undefined")
    module.exports = { MARKER, loginCommand, parseEnv0, envDelta, launchNow, launchEnv, MAX_AGE, LAUNCH_WAIT };
