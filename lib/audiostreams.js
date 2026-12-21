const GENERIC = /^(chromium|chrome|electron|webrtc voiceengine|alsa plug-in.*|pipewire alsa.*|pulseaudio|playback|audio stream|libcanberra|qtmultimedia|gstreamer)$/i;

function _title(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

function streamInfo(props, nodeName) {
    const p = props || {};
    const bin = String(p["application.process.binary"] || "").replace(/^.*\//, "");
    const node = String(p["node.name"] || nodeName || "");
    const hidden = node === "sell_eq_output" || bin === "quickshell" || bin === "qs" || node === "quickshell";
    let name = String(p["application.name"] || "");
    if (!name || GENERIC.test(name)) name = bin ? _title(bin) : "";
    if (!name) name = String(p["node.description"] || p["media.name"] || node || "");
    const icon = String(p["pipewire.access.portal.app_id"] || p["application.icon_name"] || (bin ? bin.toLowerCase() : "") || p["application.id"] || "");
    const media = String(p["media.name"] || "");
    return { name, icon, media: media === name || media.toLowerCase() === name.toLowerCase() ? "" : media, hidden };
}

function playingIds(groups, active) {
    const n = groups && typeof groups.length === "number" ? groups.length : 0, out = [];
    for (let i = 0; i < n; i++) {
        const g = groups[i], id = g?.source?.id;
        if (g?.state === active && id !== undefined && out.indexOf(id) < 0) out.push(id);
    }
    return out;
}

if (typeof module !== "undefined") module.exports = { streamInfo, playingIds };
