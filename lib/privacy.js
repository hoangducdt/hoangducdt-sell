// Who is using the microphone, the camera or the screen right now (the bar's privacy chip).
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
    for (const a of (u.camera || []).concat(u.mic || [])) _push(apps, a);
    if ((u.screen || []).length) return { kind: "screen", icon: "screen_share", apps };
    if ((u.camera || []).length) return { kind: "camera", icon: "videocam", apps };
    if ((u.mic || []).length) return { kind: "mic", icon: "mic", apps };
    return null;
}

if (typeof module !== "undefined") module.exports = { UNKNOWN, usage, summary };
