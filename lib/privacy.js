// Who is using the microphone, the camera, the screen or (6.112.1) the location right now (the bar's privacy chip).
// links: PipeWire link groups as plain objects { active, source: { cls, props }, target: { cls, props } }
//   (cls = media.class; the QML side reads them from Pipewire.linkGroups, tracked so they are live).
// casts: niri's screencasts (event stream CastsChanged / CastStartedOrChanged / CastStopped, lib/niri.js).
// A capture of a speaker (Audio/Sink monitor: the visualiser, a recorder taking system sound) is not the
// microphone; niri's screencast stream (Stream/Output/Video) is not a camera.

// QML passes AS.streamInfo (lib/audiostreams.js) as `info`; node requires it.
const _AS = (typeof require !== "undefined") ? require("./audiostreams.js") : null;

// a stream without an app name (some CLI / sandboxed apps) still counts — the chip shows it as
// "unknown app" (UNKNOWN, translated by the QML side): the indicator never goes quiet (R1#12)
const UNKNOWN = "?";
function _push(list, v) { v = v || UNKNOWN; if (list.indexOf(v) < 0) list.push(v); }

function usage(links, casts, info) {
    const name = info || (_AS ? _AS.streamInfo : null);
    const mic = [], camera = [];
    for (const l of links || []) {
        if (!l || !l.active || !l.source || !l.target) continue;
        const src = String(l.source.cls || ""), dst = String(l.target.cls || "");
        const app = name ? name(l.target.props || {}, "").name : "";
        if (dst === "Stream/Input/Audio" && /^Audio\/Source/.test(src)) _push(mic, app);
        else if (dst === "Stream/Input/Video" && /^Video\/Source/.test(src)) _push(camera, app);
    }
    const screen = (casts || []).filter(c => c && c.is_active).map(c => {
        const t = c.target || {};
        return { id: c.stream_id, output: (t.Output && t.Output.name) || "", window: (t.Window && t.Window.id !== undefined) ? t.Window.id : null };
    });
    return { mic, camera, screen };
}

// What the chip shows: the most sensitive kind in use and the apps (null = nothing in use).
function summary(u) {
    if (!u) return null;
    const apps = [];
    for (const a of (u.camera || []).concat(u.mic || [], u.location || [])) _push(apps, a);
    if ((u.screen || []).length) return { kind: "screen", icon: "screen_share", apps };
    if ((u.camera || []).length) return { kind: "camera", icon: "videocam", apps };
    if ((u.mic || []).length) return { kind: "mic", icon: "mic", apps };
    if ((u.location || []).length) return { kind: "location", icon: "location_on", apps };   // 6.112.1: GeoClue
    return null;
}

// The screen-share menu (5.76): what the casts show now and what niri's dynamic cast target can switch to.
// casts: Niri.state.casts; windows: Niri.state.windows; outputs: screen names; focusedId: the focused
// window's id (null = none). Each item carries its `niri msg action` argv; label keys are Vietnamese
// (the QML side translates them, a window's own title is shown as is).
//   dynamic: a cast that follows niri's dynamic target exists (set-dynamic-cast-* act on it)
//   target:  what that cast shows now { kind: window | output | nothing, id?, name? }
//   items:   [{ kind: focused | window | output | clear | stop, label, argv, current }]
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
    // stop: PipeWire casts only — niri cannot stop wlr-screencopy casts over IPC; one row per session
    const sessions = [];
    for (const c of list) {
        if (c.kind !== "PipeWire" || c.session_id === undefined || sessions.indexOf(c.session_id) >= 0) continue;
        sessions.push(c.session_id);
        items.push({ kind: "stop", label: "Dừng chia sẻ", argv: ["stop-cast", "--session-id", String(c.session_id)], current: false });
    }
    return { dynamic: !!dyn, target, items, count: list.length };
}

if (typeof module !== "undefined") module.exports = { UNKNOWN, usage, summary, castMenu };
