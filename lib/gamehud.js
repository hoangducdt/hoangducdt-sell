// Game HUD (5.72): the lines the Vulkan FPS layer (native/fps-layer) sends, the numbers shown
// from them, which game the HUD follows, and the gameHud settings. Pure — QML and node.

// "v1 <pid> <ppid> <swapchain> <ft_us,ft_us,…> <comm…>" — comm last: it may hold spaces
const PROTO = "v1";
const MAX_LINE = 65536, MAX_FT = 4096;
const LINE_RE = /^v1 (\d+) (\d+) (\d+) (\d+(?:,\d+)*)(?: (.*))?$/;
function parseLine(line) {
    const s = String(line ?? "").replace(/\r?\n$/, "");
    if (!s || s.length > MAX_LINE) return null;
    const m = LINE_RE.exec(s);
    if (!m) return null;
    const ft = m[4].split(",").map(Number);
    if (ft.length > MAX_FT || ft.some(v => !(v > 0))) return null;
    return { pid: +m[1], ppid: +m[2], sc: +m[3], ft, exe: m[5] ?? "" };
}

// MangoHud's window (src/fps_metrics.h max_size): the last 10000 frames
const WINDOW_FRAMES = 10000, SILENT_MS = 2000, NOW_MS = 1000, BUSY_MS = 2000, GRAPH_FRAMES = 120;
// sources: "pid:swapchain" → { pid, ppid, exe, last, frames: [{ t, ft }] } (a batch's frames share its time).
// Updated in place (ten batches a second into a 10000-frame window: no copy of the window per batch).
function feed(src, rec, nowMs) {
    const key = rec.pid + ":" + rec.sc;
    const s = src[key] || (src[key] = { pid: rec.pid, ppid: rec.ppid, exe: rec.exe, last: nowMs, frames: [] });
    s.last = nowMs; s.ppid = rec.ppid; s.exe = rec.exe;
    for (const ft of rec.ft) s.frames.push({ t: nowMs, ft });
    if (s.frames.length > WINDOW_FRAMES) s.frames.splice(0, s.frames.length - WINDOW_FRAMES);
    return src;
}
function expire(src, nowMs) {
    const keys = Object.keys(src), keep = keys.filter(k => nowMs - src[k].last <= SILENT_MS);
    if (keep.length === keys.length) return src;   // nothing gone: the same object, no change signal
    const out = {};
    for (const k of keep) out[k] = src[k];
    return out;
}
// whether the follow-the-game Timer runs: a source is reporting (live), the HUD shows, or a hand
// "off" still has to be cleared once the game is gone (forcedAfter) — not at rest (audit 6 R5#P3)
function ticking(st) { return !!st.enabled && (!!st.live || !!st.visible || st.forced === false); }
// the focused window's process, else its child (a launcher's game), else the busiest of the last 2 s
function pickSource(src, focusPid, nowMs) {
    const keys = Object.keys(src);
    if (!keys.length) return "";
    // of several swapchains of one process, the one drawing last (a recreated swapchain, not the dead one)
    const by = f => keys.filter(k => f(src[k])).sort((x, y) => src[y].last - src[x].last)[0];
    const own = focusPid > 0 && (by(s => s.pid === focusPid) || by(s => s.ppid === focusPid));
    if (own) return own;
    let best = "", most = -1;
    for (const k of keys) {
        const n = src[k].frames.filter(f => nowMs - f.t <= BUSY_MS).length;
        if (n > most) { most = n; best = k; }
    }
    return best;
}
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
// fps: the last second; avg, 1 % / 0.1 % low: the whole window, as MangoHud's fps_metrics.h —
// frametimes sorted slowest first, the value at idx = floor(p * n - 1), shown as 1e6 / frametime
function stats(frames, nowMs) {
    if (!frames || !frames.length) return null;
    const ft = frames.map(f => f.ft);
    const recent = frames.filter(f => nowMs - f.t <= NOW_MS).map(f => f.ft);
    const slow = ft.slice().sort((a, b) => b - a);
    const pct = p => { const i = Math.floor(p * slow.length - 1); return 1e6 / slow[Math.max(0, Math.min(slow.length - 1, i))]; };
    return { fps: 1e6 / mean(recent.length ? recent : ft), avg: 1e6 / mean(ft), low1: pct(0.01), low01: pct(0.001),
             ft: ft.slice(-GRAPH_FRAMES) };
}
// Whether the source followed is the focused window's: its process or its child — or any source while
// the focused window is an X11 one (Proton / Wine games: niri sees xwayland-satellite's pid, never the
// game's). A game left running behind a browser does not keep the HUD up over the browser.
function followed(src, key, focusPid, focusComm) {
    const s = key ? src[key] : null;
    if (!s) return false;
    return (focusPid > 0 && (s.pid === focusPid || s.ppid === focusPid)) || /^xwayland/.test(String(focusComm || ""));
}
// What shows: off in Settings hides everything; a hand choice (toggle / IPC / bind) wins; else, with
// "auto", while Game Mode is on or the focused game sends frames
function shown(st) {
    if (!st.enabled) return false;
    if (st.forced === true || st.forced === false) return st.forced;
    return !!st.auto && (!!st.gameMode || !!st.hasSource);
}
// the hand choice after an action: toggle / on / off; "tick": a "hide" chosen in a game ends with the
// game (the next game shows again), a "show" chosen by hand stays
function forcedAfter(action, forced, visible, st) {
    if (action === "toggle") return !visible;
    if (action === "on") return true;
    if (action === "off") return false;
    if (forced === false && !st.gameMode && !st.hasSource) return null;
    return forced;
}
// ── what the cells show (empty = hidden) ──
function shortGpu(name) {
    const s = String(name || "").replace(/\b(NVIDIA|GeForce|AMD|Radeon(?= RX)|Intel\(R\)|Intel|Graphics)\b/g, "").replace(/\s+/g, " ").trim();
    return s || "GPU";
}
function _r(v) { return v >= 0 ? String(Math.round(v)) : ""; }
function _size(mb) { return mb >= 1024 ? (mb / 1024).toFixed(1) + " GB" : Math.round(mb) + " MB"; }
function _pair(u, t) {
    if (!(u >= 0 && t > 0)) return "";
    const a = _size(u), b = _size(t);
    return a.slice(-3) === b.slice(-3) ? a.slice(0, -3) + "/" + b : a + "/" + b;
}
function texts(stat, hw) {
    const h = hw || {}, s = stat;
    const unit = (v, u) => v >= 0 ? _r(v) + u : "";
    const ms = s && s.ft && s.ft.length ? (mean(s.ft) / 1000).toFixed(1) : "";
    return {
        fps: s ? _r(s.fps) : "", avg: s ? _r(s.avg) : "", low1: s ? _r(s.low1) : "", low01: s ? _r(s.low01) : "", ms,
        gpu: { name: shortGpu(h.gpuName), use: unit(h.gpuUse, "%"), temp: unit(h.gpuTemp, "°C"), power: unit(h.gpuPower, "W") },
        cpu: { name: "CPU", use: unit(h.cpuUse, "%"), temp: unit(h.cpuTemp, "°C"), power: unit(h.cpuPower, "W") },
        ram: _pair(h.ramUsed, h.ramTotal), vram: _pair(h.vramUsed, h.vramTotal)
    };
}
// CPU model as the sample panel shows it: "AMD Ryzen 7 5800X 8-Core Processor" → "Ryzen 7 5800X"
function shortCpu(name) {
    const s = String(name || "").replace(/\((R|TM)\)/g, "").replace(/\b(AMD|Intel|Processor|CPU|\d+th Gen|\d+-Core|with Radeon.*)\b/gi, "")
        .replace(/@.*$/, "").replace(/\s+/g, " ").trim();
    return s || "CPU";
}
// The process an app's command starts — what the layer compares with /proc/self/comm (15 bytes).
// Launchers that start something else (a Steam game's .exe, a flatpak sandbox) give "".
const COMM_MAX = 15;
function procOf(cmd) {
    const a = (cmd || []).map(String).filter(x => x);
    let i = 0;
    if (a[i] && /(^|\/)env$/.test(a[i])) { i++; while (a[i] && /^[A-Za-z_][A-Za-z0-9_]*=/.test(a[i])) i++; }
    const prog = (a[i] || "").split("/").pop().toLowerCase();
    if (!prog || prog === "flatpak" || (prog === "steam" && a.slice(i + 1).some(x => /^steam:\/\//.test(x)))) return "";
    return prog.slice(0, COMM_MAX);
}
// The maker of a part from its name / vendor id; the HUD's colour for it: "auto" = the maker's own
// colour (unknown maker: the theme's), "" = the theme's, "#rrggbb" = the user's
const VENDOR_COLORS = { nvidia: "#76B900", amd: "#ED1C24", intel: "#0071C5" };
function vendorOf(s) {
    const t = String(s || "");
    if (/nvidia|geforce|quadro|\brtx\b|\bgtx\b/i.test(t)) return "nvidia";
    if (/authenticamd|\bamd\b|radeon|ryzen|threadripper|epyc|navi\b/i.test(t)) return "amd";
    if (/genuineintel|intel|iris|\barc\b|core\(?tm\)?|xeon|\buhd\b/i.test(t)) return "intel";
    return "";
}
function colorFor(setting, vendor) {
    if (setting === "auto") return VENDOR_COLORS[vendor] || "";
    return setting || "";
}
// After scripts/fps-listen.py exits (code; plan = lib/proc.js restartPlan's answer): what Settings
// shows and when to start it again — exit 3 = another shell has the socket (look again every 10 s)
function listenerNext(code, plan) {
    if (code === 3) return { state: "busy", retryMs: 10000 };
    return plan.delay >= 0 ? { state: "restarting", retryMs: plan.delay } : { state: "failed", retryMs: -1 };
}
function level(fps, th) { return fps < th[0] ? "low" : fps < th[1] ? "mid" : "high"; }

// ── settings (config key gameHud; same object as lib/defaults.js gameHud — tests/gamehud.test.js) ──
const BLOCKS = ["fps", "frametime", "gpu", "cpu", "ram", "vram", "net", "game"];   // (net: 6.114, lib/netping.js)
const NET_TARGETS = ["cloudflare", "google", "router"];
const CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"];
const STYLES = ["panel", "strip"], LAYER_MODES = ["all", "per-game"];
const DEFAULTS = {
    enabled: true, auto: true, style: "panel", blocks: ["fps", "gpu", "vram", "cpu", "ram"],
    corner: "top-left", offsetX: 10, offsetY: 10, output: "", scale: 1, opacity: 0, blur: false,
    gpuColor: "auto", cpuColor: "auto", thresholds: [30, 60], periodMs: 500, layerMode: "per-game", netTarget: "cloudflare",
    exclude: ["firefox", "chromium", "chrome", "brave", "electron", "code", "discord", "vesktop", "steamwebhelper", "obs", "quickshell", "kitty"]
};
// The screen the HUD goes on: the saved one (gameHud.output, a monitor key read back as its port by
// Config.portOf) when connected, else the focused one, else the first (audit 6 R3#M2: a port saved, the
// monitor on another port → screens[0], not the game's screen)
function outputFor(port, names, focused) {
    const l = names || [];
    if (port && l.indexOf(port) >= 0) return port;
    if (focused && l.indexOf(focused) >= 0) return focused;
    return l.length ? l[0] : "";
}
function _num(v, lo, hi, d) { const n = Number(v); return v === null || v === undefined || v === "" || isNaN(n) ? d : Math.min(hi, Math.max(lo, n)); }
function _one(v, list, d) { return list.indexOf(v) >= 0 ? v : d; }
function _color(v) { return v === "auto" || (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v)) ? v : ""; }
function _uniq(a) { return a.filter((x, i) => a.indexOf(x) === i); }
function settings(cfg) {
    const c = cfg || {}, d = DEFAULTS;
    const th = Array.isArray(c.thresholds) && c.thresholds.length === 2 ? c.thresholds.map(v => _num(v, 1, 1000, 0)).sort((a, b) => a - b) : d.thresholds.slice();
    return {
        enabled: typeof c.enabled === "boolean" ? c.enabled : d.enabled,
        auto: typeof c.auto === "boolean" ? c.auto : d.auto,
        style: _one(c.style, STYLES, d.style),
        blocks: Array.isArray(c.blocks) ? _uniq(c.blocks.filter(b => BLOCKS.indexOf(b) >= 0)) : d.blocks.slice(),
        corner: _one(c.corner, CORNERS, d.corner),
        offsetX: Math.round(_num(c.offsetX, 0, 4000, d.offsetX)), offsetY: Math.round(_num(c.offsetY, 0, 4000, d.offsetY)),
        output: typeof c.output === "string" ? c.output : d.output,
        scale: _num(c.scale, 0.6, 2, d.scale), opacity: _num(c.opacity, 0, 1, d.opacity),
        blur: typeof c.blur === "boolean" ? c.blur : d.blur,
        gpuColor: c.gpuColor === undefined ? d.gpuColor : _color(c.gpuColor), cpuColor: c.cpuColor === undefined ? d.cpuColor : _color(c.cpuColor),
        thresholds: th.some(v => !v) ? d.thresholds.slice() : th,
        periodMs: Math.round(_num(c.periodMs, 250, 2000, d.periodMs)),
        layerMode: _one(c.layerMode, LAYER_MODES, d.layerMode),
        netTarget: _one(c.netTarget, NET_TARGETS, d.netTarget),
        exclude: Array.isArray(c.exclude) ? _uniq(c.exclude.filter(x => typeof x === "string").map(x => x.trim().toLowerCase().slice(0, COMM_MAX)).filter(x => x)) : d.exclude.slice()
    };
}

if (typeof module !== "undefined") module.exports = { ticking, outputFor, listenerNext, VENDOR_COLORS, vendorOf, colorFor, shortCpu, procOf, COMM_MAX, followed, texts, shortGpu, shown, forcedAfter, PROTO, parseLine, feed, expire, pickSource, stats, level, BLOCKS, NET_TARGETS, CORNERS, STYLES, LAYER_MODES, DEFAULTS, settings, WINDOW_FRAMES, SILENT_MS };
