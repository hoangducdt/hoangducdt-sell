// Airplane mode (Quick settings): every radio blocked through rfkill — /dev/rfkill is the seat
// user's (systemd uaccess), so no root. State read from `rfkill -J` when the panel opens (no poll).

// `rfkill -J` → { radios, airplane (all blocked, soft or hard), hard (radios blocked by a switch) }
function parse(text) {
    let devs = [];
    try { devs = (JSON.parse(String(text || "")).rfkilldevices) || []; } catch (e) { devs = []; }
    if (!Array.isArray(devs)) devs = [];
    const blocked = x => x && (x.soft === "blocked" || x.hard === "blocked");
    return {
        radios: devs.length,
        airplane: devs.length > 0 && devs.every(blocked),
        hard: devs.filter(x => x && x.hard === "blocked").length
    };
}

// on → turn every radio back on; off → block them all
function toggleArgv(airplane) { return ["rfkill", airplane ? "unblock" : "block", "all"]; }

if (typeof module !== "undefined") module.exports = { parse, toggleArgv };
