// Custom bar modules (5.43): an icon + the first line a command prints (Settings → Bar).
// Config: customModules = [{ id, icon, label, command, click, interval, stream }] — its own config
// section, left out of a preset unless saved "with commands", and taken from one only after the user
// confirmed each new command (lib/presets.js COMMANDS, 5.85). interval 0 = run at start and after a click only (no polling); else every 5 s – 1 day.
// stream = the command keeps running and each line it prints is the new text.

const ID = /^custom-[a-z0-9-]{1,40}$/;

function _num(x) { const n = Number(x); return isFinite(n) ? n : 0; }

function newId(list) {
    const used = new Set((list || []).map(m => m && m.id));
    for (let i = 1; ; i++) if (!used.has("custom-" + i)) return "custom-" + i;
}

function normalize(list) {
    const out = [];
    for (const m of Array.isArray(list) ? list : []) {
        if (!m || typeof m !== "object" || typeof m.command !== "string" || !m.command.trim()) continue;
        const id = typeof m.id === "string" && ID.test(m.id) && !out.some(o => o.id === m.id) ? m.id : newId(out.concat(list.filter(x => x && x.id)));
        const iv = Math.round(_num(m.interval));
        out.push({
            id,
            icon: typeof m.icon === "string" && /^[a-z0-9_]{1,64}$/.test(m.icon) ? m.icon : "terminal",
            label: typeof m.label === "string" ? m.label.slice(0, 40) : "",
            command: m.command.slice(0, 2000),
            click: typeof m.click === "string" ? m.click.slice(0, 2000) : "",
            interval: iv <= 0 ? 0 : Math.max(5, Math.min(86400, iv)),
            stream: m.stream === true
        });
    }
    return out;
}

// what the chip shows: the first non-empty line, without control characters, at most `max` long
function outputText(raw, max) {
    const line = String(raw == null ? "" : raw).split("\n").map(l => l.replace(/[\u0000-\u001f\u007f]/g, "").trim()).find(l => l) || "";
    return max > 0 && line.length > max ? line.slice(0, max - 1) + "…" : line;
}

// the command through sh; ended after `secs` (KILL 2 s later) so a hung one never piles up.
// secs 0 (stream): no limit
function runArgv(cmd, secs) {
    const sh = ["sh", "-c", String(cmd)];
    return secs > 0 ? ["timeout", "-k", "2", String(secs)].concat(sh) : sh;
}

if (typeof module !== "undefined") module.exports = { ID, newId, normalize, outputText, runArgv };
