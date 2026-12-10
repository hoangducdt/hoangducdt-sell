// Audio streams (PipeWire nodes) → what the "apps" list shows: { name, icon, media, hidden }.
// icon is a key for DesktopEntries / the icon theme (portal app id, icon name or binary).

// Names apps report that say nothing about which app it is (Chromium/Electron/ALSA/WebRTC).
const GENERIC = /^(chromium|chrome|electron|webrtc voiceengine|alsa plug-in.*|pipewire alsa.*|pulseaudio|playback|audio stream|libcanberra|qtmultimedia|gstreamer)$/i;

function _title(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

function streamInfo(props, nodeName) {
    const p = props || {};
    const bin = String(p["application.process.binary"] || "").replace(/^.*\//, "");
    const node = String(p["node.name"] || nodeName || "");
    // the shell's own UI sounds and the equalizer's processed output aren't apps
    const hidden = node === "sell_eq_output" || bin === "quickshell" || bin === "qs" || node === "quickshell";
    let name = String(p["application.name"] || "");
    if (!name || GENERIC.test(name)) name = bin ? _title(bin) : "";
    if (!name) name = String(p["node.description"] || p["media.name"] || node || "");
    const icon = String(p["pipewire.access.portal.app_id"] || p["application.icon_name"] || (bin ? bin.toLowerCase() : "") || p["application.id"] || "");
    const media = String(p["media.name"] || "");
    return { name, icon, media: media === name || media.toLowerCase() === name.toLowerCase() ? "" : media, hidden };
}

// The ids of the streams playing now: the source of a link group that is Active (a paused / corked /
// idle stream's links sit in Init or Paused → no wire to the core). `groups`: Pipewire.linkGroups
// (a QML list too), each { source, target, state }; their state is only real while they are tracked
// (PwObjectTracker), else it reads Unlinked.
function playingIds(groups, active) {
    const n = groups && typeof groups.length === "number" ? groups.length : 0, out = [];
    for (let i = 0; i < n; i++) {
        const g = groups[i], id = g?.source?.id;
        if (g?.state === active && id !== undefined && out.indexOf(id) < 0) out.push(id);
    }
    return out;
}

if (typeof module !== "undefined") module.exports = { streamInfo, playingIds };
