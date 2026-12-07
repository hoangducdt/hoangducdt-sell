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

if (typeof module !== "undefined")
    module.exports = { MARKER, loginCommand, parseEnv0, envDelta };
