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
            onUpdate: typeof m.onUpdate === "string" ? m.onUpdate.slice(0, 2000) : "",
            interval: iv <= 0 ? 0 : Math.max(5, Math.min(86400, iv)),
            stream: m.stream === true,
            graph: ["line", "bar", "gauge"].indexOf(m.graph) >= 0 ? m.graph : "off",
            runIf: typeof m.runIf === "string" ? m.runIf.slice(0, 2000) : "",
            hideEmpty: m.hideEmpty === true,
            restart: m.restart === undefined || m.restart === null ? 10 : Math.max(0, Math.min(86400, Math.round(_num(m.restart)))),
            signal: (n => n >= 1 && n <= 64 ? n : 0)(Math.round(_num(m.signal)))
        });
    }
    return out;
}

function outputText(raw, max) {
    const line = String(raw == null ? "" : raw).split("\n").map(l => l.replace(/[\u0000-\u001f\u007f]/g, "").trim()).find(l => l) || "";
    return max > 0 && line.length > max ? line.slice(0, max - 1) + "…" : line;
}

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

const SKIP = "__sell_custom_skip__";

function runArgv(cmd, secs, runIf) {
    const sh = runIf && String(runIf).trim()
        ? ["sh", "-c", 'sh -c "$1" >/dev/null 2>&1 </dev/null || { echo ' + SKIP + '; exit 0; }; exec sh -c "$2"', "sell-custom", String(runIf), String(cmd)]
        : ["sh", "-c", String(cmd)];
    return secs > 0 ? ["timeout", "-k", "2", String(secs)].concat(sh) : sh;
}

function isSkip(raw) {
    const line = String(raw == null ? "" : raw).split("\n").map(l => l.trim()).find(l => l);
    return line === SKIP;
}

function hidden(mod, res, skipped) {
    if (!mod || skipped) return true;
    return mod.hideEmpty === true && !(res && (res.text || res.percentage >= 0));
}

function matches(mod, id, sig) {
    if (!mod) return false;
    return id === "all" || (!!id && id === mod.id) || (sig > 0 && mod.signal === sig);
}

function restartDelay(mod) {
    return mod && mod.restart > 0 ? mod.restart * 1000 : -1;
}

function updateSpec(mod, prevText, res) {
    if (!mod || typeof mod.onUpdate !== "string" || !mod.onUpdate.trim() || prevText === null || prevText === undefined) return null;
    if (!res || res.text === prevText) return null;
    return { command: ["sh", "-c", mod.onUpdate],
             environment: { SELL_TEXT: String(res.text), SELL_PERCENTAGE: res.percentage >= 0 ? String(res.percentage) : "" } };
}

if (typeof module !== "undefined") module.exports = { updateSpec, ID, SKIP, newId, normalize, outputText, parseOutput, runArgv, isSkip, hidden, matches, restartDelay };
