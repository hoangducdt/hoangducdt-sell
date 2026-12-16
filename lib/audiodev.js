// Audio devices: switching the output from a key / IPC (the OSD names it), and the cards' profiles.

// the output after (dir 1) / before (dir -1) `current` in `names`, wrapping ("" = none other)
function nextOutput(names, current, dir) {
    const l = Array.isArray(names) ? names : [];
    if (l.length < 2 && l[0] === current) return "";
    if (!l.length) return "";
    const i = l.indexOf(current);
    if (i < 0) return l[0];
    return l[(i + (dir < 0 ? -1 : 1) + l.length) % l.length];
}

function label(n) { return n ? String(n.description || n.nickname || n.name || "") : ""; }

// show the OSD for an output switch: armed (not startup), a real new name (not a sink gone briefly)
function outputChanged(armed, last, now) { return !!armed && !!now && now !== last; }

// Card profiles (Bluetooth A2DP ↔ headset with mic, HDMI / S/PDIF…): read only while the sound popup
// shows a device, through pipewire-pulse's pactl.
const CARDS_ARGV = ["pactl", "-f", "json", "list", "cards"];
function setProfileArgv(card, profile) { return ["pactl", "set-card-profile", String(card), String(profile)]; }

function parseCards(text) {
    let d;
    try { d = JSON.parse(String(text || "")); } catch (e) { return []; }
    if (!Array.isArray(d)) return [];
    return d.filter(c => c && typeof c === "object" && c.name).map(c => ({
        index: Number(c.index), name: String(c.name), active: String(c.active_profile || ""),
        profiles: Object.keys(c.profiles || {}).map(k => {
            const p = c.profiles[k] || {};
            return { name: k, description: String(p.description || k), sinks: Number(p.sinks) || 0, sources: Number(p.sources) || 0, available: p.available !== false };
        })
    }));
}

// the profiles a device (a node: its `device.id`, output or input) can switch between; list is
// empty when there is nothing to choose
function profilesFor(cards, deviceId, isSink) {
    const c = (cards || []).find(x => x.index === Number(deviceId));
    if (!c) return { card: "", active: "", list: [] };
    const list = c.profiles.filter(p => p.available && p.name !== "off" && (isSink ? p.sinks > 0 : p.sources > 0))
        .map(p => ({ name: p.name, label: p.description }));
    return { card: c.name, active: c.active, list: list.length > 1 ? list : [] };
}

// 6.102.1: a Bluetooth card's A2DP codec — pipewire-pulse answers messages on /card/<card>/bluez:
// list-codecs (JSON [{ name, description }]), get-codec, switch-codec "<name>"
const BLUEZ_RE = /^bluez_card\.[A-Za-z0-9_.:-]+$/;
function isBluez(card) { return BLUEZ_RE.test(String(card || "")); }
function _path(card) { return "/card/" + card + "/bluez"; }
function codecReadArgv(card) {
    if (!isBluez(card)) return null;
    return ["sh", "-c", 'pactl send-message "$1" list-codecs; echo; pactl send-message "$1" get-codec; echo', "sh", _path(card)];
}
function codecSetArgv(card, name) {
    if (!isBluez(card) || !name || typeof name !== "string") return null;
    return ["pactl", "send-message", _path(card), "switch-codec", JSON.stringify(name)];
}
function parseCodecs(text) {
    const lines = String(text || "").split("\n").map(l => l.trim()).filter(l => l);
    let list = [];
    try {
        const d = JSON.parse(lines[0] || "");
        if (Array.isArray(d)) list = d.filter(c => c && c.name !== undefined).map(c => ({ name: String(c.name), label: String(c.description || c.name) }));
    } catch (e) { list = []; }
    let cur = String(lines[1] || "").replace(/^"|"$/g, "");
    if (cur === "null") cur = "";
    return { list: list.length > 1 ? list : [], current: cur };
}

if (typeof module !== "undefined") module.exports = { nextOutput, label, outputChanged, CARDS_ARGV, setProfileArgv, parseCards, profilesFor, isBluez, codecReadArgv, codecSetArgv, parseCodecs };
