// 6.121: failed systemd units, system and user (docs/6.121-failed-units.md) — read-only.
// Each line: "S\t<unit> <load> <active> <sub> <description>" (system) or "U\t…" (user).
const CHECK_SH = "systemctl --failed --no-legend --plain --no-pager 2>/dev/null | sed 's/^/S\\t/'; " +
    "systemctl --user --failed --no-legend --plain --no-pager 2>/dev/null | sed 's/^/U\\t/'";
// a unit entering the failed state / a start job failing (systemd's SD_MESSAGE_UNIT_FAILURE_RESULT and
// SD_MESSAGE_UNIT_FAILED), system and own user journal: a line each time → read the list again (no polling)
const WATCH_SH = "exec journalctl -f -n0 -q -o cat MESSAGE_ID=d9b373ed55a64feb8242e02dbe79a49c MESSAGE_ID=be02cf6855d2428ba40df7e9d022f03d";
const UNIT = /^[A-Za-z0-9@_.:\\-]+\.(service|socket|timer|mount|automount|swap|target|path|slice|scope|device)$/;

function parse(text) {
    const out = [];
    for (const line of String(text || "").split("\n")) {
        const tab = line.indexOf("\t");
        if (tab < 0) continue;
        const scope = line.slice(0, tab) === "S" ? "system" : line.slice(0, tab) === "U" ? "user" : "";
        const w = line.slice(tab + 1).replace(/^\s*●\s*/, "").trim().split(/\s+/);
        if (!scope || !UNIT.test(w[0] || "")) continue;
        out.push({ scope, unit: w[0], desc: w.slice(4).join(" ") });
    }
    return out;
}

// the chip's tooltip: a line per unit (T translates)
function tip(units, T) {
    return (units || []).map(u => u.unit + (u.desc ? " — " + u.desc : "") + " (" + T(u.scope === "user" ? "người dùng" : "hệ thống") + ")").join("\n");
}

if (typeof module !== "undefined") module.exports = { CHECK_SH, WATCH_SH, parse, tip };
