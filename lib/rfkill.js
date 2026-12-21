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

function toggleArgv(airplane) { return ["rfkill", airplane ? "unblock" : "block", "all"]; }

if (typeof module !== "undefined") module.exports = { parse, toggleArgv };
