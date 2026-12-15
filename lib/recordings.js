// Screen recordings (Quick settings → Quay màn hình → details): the files in <Videos>/Recordings,
// newest first. Listed by `find` only when the page opens.

const VIDEO = /\.(mp4|mkv|webm|mov)$/i;

// the listing: modification time, size, path — NUL-separated (a name may hold anything but NUL)
function listArgv(dir) { return ["find", dir, "-maxdepth", "1", "-type", "f", "-printf", "%T@\\t%s\\t%p\\0"]; }

// find's output → [{ path, name, time (ms), size }], newest first, at most `max`
function parse(text, max) {
    const out = [];
    for (const rec of String(text || "").split("\0")) {
        const m = /^(\d+(?:\.\d+)?)\t(\d+)\t([\s\S]+)$/.exec(rec);   // ([\s\S]: QML's JS has no "s" flag)
        if (!m || !VIDEO.test(m[3])) continue;
        out.push({ path: m[3], name: m[3].slice(m[3].lastIndexOf("/") + 1), time: Math.round(parseFloat(m[1]) * 1000), size: parseInt(m[2], 10) });
    }
    out.sort((a, b) => b.time - a.time);
    return out.slice(0, max > 0 ? max : out.length);
}

// Replay buffer (5.42): gpu-screen-recorder keeps the last `seconds` in RAM (-r) and writes them to
// `dir` (Replay_<date>.mp4) on SIGUSR1. Constant bitrate (-bm cbr): the RAM it takes is known
// (≈ 15 Mbit/s × seconds). Audio = what the speakers play, only when asked; never the microphone.
function replayArgv(o) {
    const n = parseInt(o && o.seconds, 10);
    const secs = isNaN(n) ? 30 : Math.max(5, Math.min(600, n));
    // through the portal (gsr sees no monitor, 5.95): asks once which screen, then restores that choice
    const target = o && o.portal ? ["-w", "portal", "-restore-portal-session", "yes", "-portal-session-token-filepath", String(o.token || "")]
                                 : ["-w", (o && o.output) || "screen"];
    const a = ["gpu-screen-recorder"].concat(target, ["-c", "mp4", "-f", "60",
               "-r", String(secs), "-bm", "cbr", "-q", "15000"]);
    if (o && o.audio) a.push("-a", "default_output");
    return a.concat(["-o", String(o && o.dir || "")]);
}

// runs only while it can be useful and costs nothing unseen: turned on, gsr there (wf-recorder has no
// replay mode), the screen not locked, not on battery (the GPU encoder runs the whole time), and no
// normal recording at the same time
function replayWanted(s) {
    return !!(s && s.enabled && s.tool === "gpu-screen-recorder" && !s.locked && !s.onBattery && !s.recording);
}

// the replay written since `since` (ms) in a parse() list, or null
function newestReplay(list, since) {
    for (const r of list || []) if (/\/Replay_[^/]*$/.test(r.path) && r.time >= since) return r;
    return null;
}

// The replay recorder ended: null when the shell stopped / restarted it, else what to tell (gsr's last
// error line, "" when it said nothing) — it ended at once, unseen, when it could not start (NVENC out
// of memory while another program held the VRAM; found 2026-12-10)
function replayEndNote(s) {
    s = s || {};
    if (s.stopping || s.restarting) return null;
    const lines = String(s.stderr || "").split("\n").map(l => l.trim()).filter(Boolean);
    const err = lines.filter(l => /error|failed|cannot|could not/i.test(l));
    return (err.length ? err[err.length - 1] : lines[lines.length - 1] || "").slice(0, 200);
}

// Pause / resume (5.75): gpu-screen-recorder toggles pause on SIGUSR2 for a normal recording (not
// replay / streaming; man gpu-screen-recorder, SIGNALS). wf-recorder documents no pause (only Ctrl+C).
function canPause(tool) { return tool === "gpu-screen-recorder"; }

// the time recorded so far (ms): from the start, minus the pauses already over (pausedMs), standing
// still at the moment of the pause in progress (pausedAt, 0 = running)
function elapsedMs(s) {
    s = s || {};
    if (!s.startedAt) return 0;
    const end = s.pausedAt > 0 ? s.pausedAt : s.now;
    return Math.max(0, end - s.startedAt - (s.pausedMs || 0));
}

// A normal recording ended: "discard" (the user threw it away: its file is removed), "saved" (stopped by
// SIGINT — gsr exits 0, wf-recorder 0/130/2 — after running long enough to write a file) or "none"
function endAction(s) {
    s = s || {};
    if (s.discard) return "discard";
    return s.ranMs > 1500 && (s.code === 0 || s.code === 130 || s.code === 2) ? "saved" : "none";
}

// The recorder probe (services/Recorder.qml): "gsr=<path>", "wf=<path>", "videos=<dir>", then one "cap=<option>" per
// line of `gpu-screen-recorder --list-capture-options`. capture: "kms" when gsr can capture a monitor (a monitor,
// "screen"…), "portal" when the portal is all it has (an NVIDIA card under Wayland, 5.95), "" when neither
function parseProbe(text) {
    const r = { gsr: false, wf: false, videos: "", capture: "" };
    const caps = [];
    for (const raw of String(text || "").split("\n")) {
        const i = raw.indexOf("="); if (i < 0) continue;
        const k = raw.slice(0, i), v = raw.slice(i + 1).trim();
        if (k === "gsr") r.gsr = v !== "";
        else if (k === "wf") r.wf = v !== "";
        else if (k === "videos") r.videos = v;
        else if (k === "cap" && v) caps.push(v.split("|")[0]);
    }
    if (caps.some(c => c !== "portal" && !c.startsWith("/dev/video"))) r.capture = "kms";
    else if (caps.includes("portal")) r.capture = "portal";
    return r;
}
// The recording tool: gsr when it captures monitors (hardware encoding, pause); else wf-recorder (wlr-screencopy,
// works on any GPU); else gsr through the portal (a screen picker the first time); else none
function pickTool(p) {
    if (p && p.gsr && p.capture === "kms") return { tool: "gpu-screen-recorder", portal: false };
    if (p && p.wf) return { tool: "wf-recorder", portal: false };
    if (p && p.gsr && p.capture === "portal") return { tool: "gpu-screen-recorder", portal: true };
    return { tool: "", portal: false };
}

if (typeof module !== "undefined") module.exports = { parseProbe, pickTool, listArgv, parse, replayArgv, replayWanted, newestReplay, replayEndNote, canPause, elapsedMs, endAction };
