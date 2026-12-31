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
const STEAM_SH = `id=$1; shift
"$@" "steam://nav/games/details/$id" &
n=0
while [ $n -lt 30 ] && ! niri msg -j windows 2>/dev/null | grep -qE '"title":"Steam[^"]*","app_id":"steam"'; do sleep 1; n=$((n + 1)); done
sleep 2
exec "$@" "steam://launch/$id/dialog"`;
function steamGame(cmd) {
    const c = cmd || [], m = /^steam:\/\/(?:rungameid\/(\d+)|launch\/(\d+)\/dialog)$/.exec(c[c.length - 1] || ""), id = m ? m[1] || m[2] : "";
    return c.length > 1 && id && Number(id) <= STEAM_APP_MAX ? id : "";
}
function launchCommand(cmd) {
    const id = steamGame(cmd);
    return id ? ["sh", "-c", STEAM_SH, "sh", id].concat(cmd.slice(0, -1)) : cmd || [];
}
const OPENING_MAX = 45000, OPENING_WARM = 15000;
const isSteam = w => w.app_id === "steam";
function openingWith(opening, id, now, windows) {
    const list = windows || [];
    return Object.assign({}, opening, { [id]: { at: now, max: list.some(isSteam) ? OPENING_WARM : OPENING_MAX, had: list.map(w => w.id) } });
}
function openingAfter(opening, windows) {
    const fresh = o => (windows || []).some(w => !isSteam(w) && !o.had.includes(w.id));
    const left = {};
    for (const id of Object.keys(opening || {})) if (!fresh(opening[id])) left[id] = opening[id];
    return left;
}
function stillOpening(opening, id, now, windows) {
    const o = openingAfter(opening, windows)[id];
    return !!o && now - o.at < o.max;
}

if (typeof module !== "undefined")
    module.exports = { MARKER, loginCommand, parseEnv0, envDelta, launchNow, launchCommand, steamGame, stillOpening, openingAfter, openingWith, OPENING_MAX, OPENING_WARM, MAX_AGE, LAUNCH_WAIT };
