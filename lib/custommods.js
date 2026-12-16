// Custom bar modules (5.43): an icon + the first line a command prints (Settings → Bar).
// Config: customModules = [{ id, icon, label, command, click, interval, stream, runIf, hideEmpty, restart, signal }] — its own config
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
            // 6.57.1: run when the text shown changes (updateSpec)
            onUpdate: typeof m.onUpdate === "string" ? m.onUpdate.slice(0, 2000) : "",
            interval: iv <= 0 ? 0 : Math.max(5, Math.min(86400, iv)),
            stream: m.stream === true,
            // 6.43.1: a small graph of the `percentage` it prints (off | line | bar | gauge)
            graph: ["line", "bar", "gauge"].indexOf(m.graph) >= 0 ? m.graph : "off",
            // 6.87.2: a command run first; it fails (exit ≠ 0) → the module is hidden, the command not run
            runIf: typeof m.runIf === "string" ? m.runIf.slice(0, 2000) : "",
            // 6.87.2: nothing printed (no text, no percentage) → hidden
            hideEmpty: m.hideEmpty === true,
            // 6.87.1: a stream that ended starts again after `restart` s (0 = never; missing = 10 s)
            restart: m.restart === undefined || m.restart === null ? 10 : Math.max(0, Math.min(86400, Math.round(_num(m.restart)))),
            // 6.87.1: `qs ipc call custom refreshSignal N` refreshes every module with this number (0 = none)
            signal: (n => n >= 1 && n <= 64 ? n : 0)(Math.round(_num(m.signal)))
        });
    }
    return out;
}

// what the chip shows: the first non-empty line, without control characters, at most `max` long
function outputText(raw, max) {
    const line = String(raw == null ? "" : raw).split("\n").map(l => l.replace(/[\u0000-\u001f\u007f]/g, "").trim()).find(l => l) || "";
    return max > 0 && line.length > max ? line.slice(0, max - 1) + "…" : line;
}

// 6.31: one line of output → what the chip shows. A JSON object (waybar-style) gives
// { text, tooltip, alt: a Material icon name (replaces the module's icon), class: "warning" /
// "critical" / "urgent" (one or a list) → highlighted, percentage 0–100 → a bar under the chip };
// anything else is plain text (outputText).
const URGENT = ["warning", "critical", "urgent"];
function parseOutput(raw, max) {
    const plain = { text: outputText(raw, max), tooltip: "", icon: "", percentage: -1, urgent: false };
    const line = plain.text.length ? String(raw).split("\n").map(l => l.trim()).find(l => l) : "";
    if (!line || line.charAt(0) !== "{") return plain;
    let o;
    try { o = JSON.parse(line); } catch (e) { return plain; }
    if (!o || typeof o !== "object" || Array.isArray(o)) return plain;
    const cls = Array.isArray(o.class) ? o.class : [o.class];
    const pct = typeof o.percentage === "number" ? o.percentage : Number(o.percentage);
    return {
        text: o.text === undefined || o.text === null ? "" : outputText(String(o.text), max),
        tooltip: typeof o.tooltip === "string" ? o.tooltip.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").slice(0, 500) : "",
        icon: typeof o.alt === "string" && /^[a-z0-9_]{1,64}$/.test(o.alt) ? o.alt : "",
        percentage: typeof o.percentage !== "boolean" && o.percentage !== "" && o.percentage !== null && isFinite(pct) ? Math.max(0, Math.min(100, pct)) : -1,
        urgent: cls.some(c => URGENT.indexOf(c) >= 0)
    };
}

// 6.87.2: printed instead of the output when the run condition failed
const SKIP = "__sell_custom_skip__";

// the command through sh; ended after `secs` (KILL 2 s later) so a hung one never piles up.
// secs 0 (stream): no limit. runIf (6.87.2): run first, quietly; it fails → SKIP is printed and the
// command never runs. Both are arguments of the script, never pasted into it.
function runArgv(cmd, secs, runIf) {
    const sh = runIf && String(runIf).trim()
        ? ["sh", "-c", 'sh -c "$1" >/dev/null 2>&1 </dev/null || { echo ' + SKIP + '; exit 0; }; exec sh -c "$2"', "sell-custom", String(runIf), String(cmd)]
        : ["sh", "-c", String(cmd)];
    return secs > 0 ? ["timeout", "-k", "2", String(secs)].concat(sh) : sh;
}

// 6.87.2: the output says the run condition failed
function isSkip(raw) {
    const line = String(raw == null ? "" : raw).split("\n").map(l => l.trim()).find(l => l);
    return line === SKIP;
}

// 6.87.2: the chip hidden — the condition failed, or nothing to show and the module hides then
function hidden(mod, res, skipped) {
    if (!mod || skipped) return true;
    return mod.hideEmpty === true && !(res && (res.text || res.percentage >= 0));
}

// 6.87.1: a refresh request (IPC) for this module — its id, "all", or its signal number
function matches(mod, id, sig) {
    if (!mod) return false;
    return id === "all" || (!!id && id === mod.id) || (sig > 0 && mod.signal === sig);
}

// 6.87.1: ms before a stream that ended starts again; -1 = it stays ended
function restartDelay(mod) {
    return mod && mod.restart > 0 ? mod.restart * 1000 : -1;
}

// 6.57.1: the module's onUpdate command for a new output res (parseOutput) after prevText (null =
// nothing shown yet: the first output is not an update) → execDetached spec, or null.
function updateSpec(mod, prevText, res) {
    if (!mod || typeof mod.onUpdate !== "string" || !mod.onUpdate.trim() || prevText === null || prevText === undefined) return null;
    if (!res || res.text === prevText) return null;
    return { command: ["sh", "-c", mod.onUpdate],
             environment: { SELL_TEXT: String(res.text), SELL_PERCENTAGE: res.percentage >= 0 ? String(res.percentage) : "" } };
}

if (typeof module !== "undefined") module.exports = { updateSpec, ID, SKIP, newId, normalize, outputText, parseOutput, runArgv, isSkip, hidden, matches, restartDelay };
