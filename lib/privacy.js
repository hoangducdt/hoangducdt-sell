const _AS = (typeof require !== "undefined") ? require("./audiostreams.js") : null;

const UNKNOWN = "?";
function _push(list, v) { v = v || UNKNOWN; if (list.indexOf(v) < 0) list.push(v); }

function usage(links, casts, info) {
    const name = info || (_AS ? _AS.streamInfo : null);
    const mic = [], camera = [], viewers = [], micSources = [];
    for (const l of links || []) {
        if (!l || !l.active || !l.source || !l.target) continue;
        const src = String(l.source.cls || ""), dst = String(l.target.cls || "");
        const props = l.target.props || {};
        if (props["application.name"] === "sell-meter" || props["media.name"] === "Peak detect") continue;
        const meta = name ? name(props, "") : null;
        if (meta && meta.hidden) continue;
        const app = meta ? meta.name : "";
        if (dst === "Stream/Input/Audio" && /^Audio\/Source/.test(src)) {
            _push(mic, app);
            const from = l.source.name || "";
            if (from && !micSources.some(m => m.name === from)) micSources.push({ name: from, muted: !!l.source.muted });
        }
        else if (dst === "Stream/Input/Video" && (src === "Stream/Output/Video" || l.source.name === "niri")) _push(viewers, app);
        else if (dst === "Stream/Input/Video" && /^Video\/Source/.test(src)) _push(camera, app);
    }
    const screen = (casts || []).filter(c => c && c.is_active).map(c => {
        const t = c.target || {};
        return { id: c.stream_id, output: (t.Output && t.Output.name) || "", window: (t.Window && t.Window.id !== undefined) ? t.Window.id : null };
    });
    return { mic, camera, screen, viewers, micSources };
}

function micMuted(u) { const m = u && u.micSources || []; return m.length > 0 && m.every(x => x.muted); }
function summary(u) {
    if (!u) return null;
    const apps = [];
    for (const a of (u.camera || []).concat(u.mic || [], u.location || [])) _push(apps, a);
    if ((u.screen || []).length) return { kind: "screen", icon: "screen_share", apps };
    if ((u.camera || []).length) return { kind: "camera", icon: "videocam", apps };
    if ((u.mic || []).length) return { kind: "mic", icon: micMuted(u) ? "mic_off" : "mic", apps };
    if ((u.location || []).length) return { kind: "location", icon: "location_on", apps };
    return null;
}

function castMenu(casts, windows, outputs, focusedId) {
    const list = (casts || []).filter(c => c && c.stream_id !== undefined);
    const dyn = list.find(c => c.is_dynamic_target);
    const t = dyn ? (dyn.target || {}) : {};
    const target = !dyn ? null
        : t.Window && t.Window.id !== undefined ? { kind: "window", id: t.Window.id }
        : t.Output && t.Output.name ? { kind: "output", name: t.Output.name }
        : { kind: "nothing" };
    const items = [];
    if (dyn) {
        if (focusedId !== null && focusedId !== undefined)
            items.push({ kind: "focused", label: "Cửa sổ đang chọn", argv: ["set-dynamic-cast-window", "--id", String(focusedId)],
                         current: target.kind === "window" && target.id === focusedId });
        for (const w of windows || []) {
            if (!w || w.id === undefined || w.id === focusedId) continue;
            items.push({ kind: "window", label: String(w.title || w.app_id || ""), appId: String(w.app_id || ""),
                         argv: ["set-dynamic-cast-window", "--id", String(w.id)], current: target.kind === "window" && target.id === w.id });
        }
        for (const o of outputs || []) {
            if (!o) continue;
            items.push({ kind: "output", label: String(o), argv: ["set-dynamic-cast-monitor", String(o)],
                         current: target.kind === "output" && target.name === o });
        }
        items.push({ kind: "clear", label: "Tạm ẩn (không chia sẻ gì)", argv: ["clear-dynamic-cast-target"], current: target.kind === "nothing" });
    }
    const sessions = [];
    for (const c of list) {
        if (c.kind !== "PipeWire" || c.session_id === undefined || sessions.indexOf(c.session_id) >= 0) continue;
        sessions.push(c.session_id);
        items.push({ kind: "stop", label: "Dừng chia sẻ", argv: ["stop-cast", "--session-id", String(c.session_id)], current: false });
    }
    return { dynamic: !!dyn, target, items, count: list.length };
}

if (typeof module !== "undefined") module.exports = { micMuted, UNKNOWN, usage, summary, castMenu };
