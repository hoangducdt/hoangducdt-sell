const MARKER = "__HDS_LOGINENV__";

const SKIP = new Set([
    "PWD", "OLDPWD", "SHLVL", "_", "TERM", "COLUMNS", "LINES", "SHELL_SESSION_ID",
    "WAYLAND_DISPLAY", "DISPLAY", "NIRI_SOCKET", "XDG_RUNTIME_DIR", "XDG_SESSION_ID",
    "XDG_SESSION_TYPE", "XDG_SESSION_CLASS", "XDG_CURRENT_DESKTOP", "XDG_SEAT", "XDG_VTNR",
    "DBUS_SESSION_BUS_ADDRESS", "INVOCATION_ID", "JOURNAL_STREAM", "MANAGERPID", "SYSTEMD_EXEC_PID",
    "NOTIFY_SOCKET", "LISTEN_FDS", "LISTEN_PID", "LISTEN_FDNAMES",
]);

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

function envDelta(login, getCurrent) {
    const delta = {};
    for (const [k, v] of Object.entries(login ?? {}))
        if (!SKIP.has(k) && getCurrent(k) !== v) delta[k] = v;
    return delta;
}

const MAX_AGE = 60000, LAUNCH_WAIT = 2500;
function launchNow(readAt, now, reading) {
    return !reading && readAt > 0 && now - readAt < MAX_AGE;
}

const STEAM_APP_MAX = 4294967295;
function launchCommand(cmd) {
    return (cmd || []).map(a => {
        const m = /^steam:\/\/rungameid\/(\d+)$/.exec(a);
        return m && Number(m[1]) <= STEAM_APP_MAX ? "steam://launch/" + m[1] + "/dialog" : a;
    });
}

if (typeof module !== "undefined")
    module.exports = { MARKER, loginCommand, parseEnv0, envDelta, launchNow, launchCommand, MAX_AGE, LAUNCH_WAIT };
