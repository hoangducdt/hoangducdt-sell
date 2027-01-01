const GENERIC = /^(chromium|chrome|electron|webrtc voiceengine|alsa plug-in.*|pipewire alsa.*|pulseaudio|playback|audio stream|libcanberra|qtmultimedia|gstreamer)$/i;

function _title(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

function levelMeter(props) {
    const p = props || {}, bin = String(p["application.process.binary"] || "").replace(/^.*\//, "");
    return p["media.name"] === "Peak detect" && (bin === "pavucontrol" || /^(parec|pacat)$/.test(bin) && p["application.name"] === "sell-meter");
}

function streamInfo(props, nodeName) {
    const p = props || {};
    const bin = String(p["application.process.binary"] || "").replace(/^.*\//, "");
    const node = String(p["node.name"] || nodeName || "");
    const app = String(p["application.name"] || "");
    const media = String(p["media.name"] || "");
    const hidden = node === "sell_eq_output" || bin === "quickshell" || bin === "qs" || node === "quickshell"
        || levelMeter(p);
    let name = app;
    if (!name || GENERIC.test(name)) name = bin ? _title(bin) : "";
    if (!name) name = String(p["node.description"] || media || node || "");
    const icon = String(p["pipewire.access.portal.app_id"] || p["application.icon_name"] || (bin ? bin.toLowerCase() : "") || p["application.id"] || "");
    return { name, icon, media: media === name || media.toLowerCase() === name.toLowerCase() ? "" : media, hidden };
}

function _levels(volumes) { return Array.prototype.slice.call(volumes || []).map(Number).filter(v => v >= 0); }
function loudest(volumes, fallback) { const l = _levels(volumes); return l.length ? Math.max(...l) : Number(fallback) || 0; }
function scaled(volumes, v) {
    const l = _levels(volumes), top = Math.max(0, ...l);
    return l.map(x => top > 0 ? x * v / top : v);
}

function playingIds(groups, active) {
    const n = groups && typeof groups.length === "number" ? groups.length : 0, out = [];
    for (let i = 0; i < n; i++) {
        const g = groups[i], id = g?.source?.id;
        if (g?.state === active && id !== undefined && out.indexOf(id) < 0) out.push(id);
    }
    return out;
}

if (typeof module !== "undefined") module.exports = { levelMeter, loudest, scaled, streamInfo, playingIds };
