// 6.56: shell event hooks (config hooks.<event>: a command line of the user's). The shell runs it
// through sh, detached, with SELL_EVENT=<event> and the event's own data as SELL_<NAME> variables:
//   startup · wallpaper (SELL_PATH) · lock · unlock · power (SELL_SOURCE=ac|battery)
//   battery (SELL_LEVEL, SELL_STATE=low|critical) · wifi (SELL_SSID, empty when disconnected)

const EVENTS = ["startup", "wallpaper", "lock", "unlock", "power", "battery", "wifi"];

function varName(k) { return "SELL_" + String(k).toUpperCase().replace(/[^A-Z0-9]+/g, "_"); }

function plan(hooks, event, vars) {
    if (EVENTS.indexOf(event) < 0 || !hooks || typeof hooks[event] !== "string") return null;
    const cmd = hooks[event].trim();
    if (!cmd) return null;
    const environment = { SELL_EVENT: event };
    for (const k of Object.keys(vars || {})) {
        const v = vars[k];
        environment[varName(k)] = v === null || v === undefined ? "" : String(v);
    }
    return { command: ["sh", "-c", cmd], environment };
}

if (typeof module !== "undefined") module.exports = { EVENTS, plan };
