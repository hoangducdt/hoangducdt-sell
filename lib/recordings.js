const VIDEO = /\.(mp4|mkv|webm|mov)$/i;

function listArgv(dir) { return ["find", dir, "-maxdepth", "1", "-type", "f", "-printf", "%T@\\t%s\\t%p\\0"]; }

function parse(text, max) {
    const out = [];
    for (const rec of String(text || "").split("\0")) {
        const m = /^(\d+(?:\.\d+)?)\t(\d+)\t([\s\S]+)$/.exec(rec);
        if (!m || !VIDEO.test(m[3])) continue;
        out.push({ path: m[3], name: m[3].slice(m[3].lastIndexOf("/") + 1), time: Math.round(parseFloat(m[1]) * 1000), size: parseInt(m[2], 10) });
    }
    out.sort((a, b) => b.time - a.time);
    return out.slice(0, max > 0 ? max : out.length);
}

function replayArgv(o) {
    const n = parseInt(o && o.seconds, 10);
    const secs = isNaN(n) ? 30 : Math.max(5, Math.min(600, n));
    const target = o && o.portal ? ["-w", "portal", "-restore-portal-session", "yes", "-portal-session-token-filepath", String(o.token || "")]
                                 : ["-w", (o && o.output) || "screen"];
    const a = ["gpu-screen-recorder"].concat(target, ["-c", "mp4", "-f", "60",
               "-r", String(secs), "-bm", "cbr", "-q", "15000"]);
    if (o && o.audio) a.push("-a", "default_output");
    return a.concat(["-o", String(o && o.dir || "")]);
}

function replayWanted(s) {
    return !!(s && s.enabled && s.tool === "gpu-screen-recorder" && !s.locked && !s.onBattery && !s.recording);
}

function newestReplay(list, since) {
    for (const r of list || []) if (/\/Replay_[^/]*$/.test(r.path) && r.time >= since) return r;
    return null;
}

function replayEndNote(s) {
    s = s || {};
    if (s.stopping || s.restarting) return null;
    const lines = String(s.stderr || "").split("\n").map(l => l.trim()).filter(Boolean);
    const err = lines.filter(l => /error|failed|cannot|could not/i.test(l));
    return (err.length ? err[err.length - 1] : lines[lines.length - 1] || "").slice(0, 200);
}

function canPause(tool) { return tool === "gpu-screen-recorder"; }

function elapsedMs(s) {
    s = s || {};
    if (!s.startedAt) return 0;
    const end = s.pausedAt > 0 ? s.pausedAt : s.now;
    return Math.max(0, end - s.startedAt - (s.pausedMs || 0));
}

function endAction(s) {
    s = s || {};
    if (s.discard) return "discard";
    const clean = s.code === 0 || s.code === 130 || s.code === 2;
    if (s.armed && !clean) return "failed";
    return s.ranMs > 1500 && clean ? "saved" : "none";
}

function parseProbe(text) {
    const r = { gsr: false, wf: false, slurp: false, videos: "", capture: "" };
    const caps = [];
    for (const raw of String(text || "").split("\n")) {
        const i = raw.indexOf("="); if (i < 0) continue;
        const k = raw.slice(0, i), v = raw.slice(i + 1).trim();
        if (k === "gsr") r.gsr = v !== "";
        else if (k === "wf") r.wf = v !== "";
        else if (k === "slurp") r.slurp = v !== "";
        else if (k === "videos") r.videos = v;
        else if (k === "cap" && v) caps.push(v.split("|")[0]);
    }
    if (caps.some(c => c !== "portal" && !c.startsWith("/dev/video"))) r.capture = "kms";
    else if (caps.includes("portal")) r.capture = "portal";
    return r;
}
function pickTool(p) {
    if (p && p.gsr && p.capture === "kms") return { tool: "gpu-screen-recorder", portal: false };
    if (p && p.wf) return { tool: "wf-recorder", portal: false };
    if (p && p.gsr && p.capture === "portal") return { tool: "gpu-screen-recorder", portal: true };
    return { tool: "", portal: false };
}

if (typeof module !== "undefined") module.exports = { parseProbe, pickTool, listArgv, parse, replayArgv, replayWanted, newestReplay, replayEndNote, canPause, elapsedMs, endAction };
