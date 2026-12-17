// UI sound effects: the packs (assets/sounds/<pack>/, made by scripts/gen-sounds.py), the events the
// shell plays, and which file an event plays — the pack's, or the user's own (sounds.custom.<event>:
// the file they chose, played from a WAV copy in the state dir, since SoundEffect only reads WAV).

const PACKS = [
    { id: "soft", label: "Êm", icon: "graphic_eq" },
    { id: "glass", label: "Pha lê", icon: "diamond" },
    { id: "wood", label: "Gỗ", icon: "forest" },
    { id: "retro", label: "Retro", icon: "videogame_asset" },
    { id: "bubble", label: "Bong bóng", icon: "bubble_chart" }
];

// id (Sounds.play) → file name in a pack, label, icon
const EVENTS = [
    { id: "click", file: "click", label: "Bấm", icon: "ads_click" },
    { id: "tick", file: "tick", label: "Tích (cuộn, kéo)", icon: "touch_app" },
    { id: "toggle", file: "toggle", label: "Bật / tắt", icon: "toggle_on" },
    { id: "switch", file: "switch", label: "Chuyển", icon: "swap_horiz" },
    { id: "swoosh", file: "swoosh", label: "Mở / đóng panel", icon: "air" },
    { id: "connect", file: "connect", label: "Kết nối", icon: "link" },
    { id: "disconnect", file: "disconnect", label: "Ngắt kết nối", icon: "link_off" },
    { id: "powerOn", file: "power_on", label: "Bật nguồn", icon: "power" },
    { id: "powerOff", file: "power_off", label: "Tắt nguồn", icon: "power_off" },
    { id: "notification", file: "notification", label: "Thông báo", icon: "notifications" },
    // 6.14.1: alarms ring with the pack's notification sound until the user picks a file of their own
    { id: "alarm", file: "notification", label: "Báo thức", icon: "alarm" }
];

function packOf(v) { return PACKS.some(p => p.id === v) ? v : "soft"; }
function eventOf(id) { return EVENTS.find(e => e.id === id) || null; }

// the user's WAV copy of their file for an event
function customWav(stateDir, id) { return stateDir + "/sounds/" + id + ".wav"; }

// the file an event plays ("" = not an event)
function sourceOf(id, pack, custom, shellDir, stateDir) {
    const e = eventOf(id);
    if (!e) return "";
    const c = custom && typeof custom[id] === "string" && custom[id] !== "";
    return c ? customWav(stateDir, id) : shellDir + "/assets/sounds/" + packOf(pack) + "/" + e.file + ".wav";
}

// The user's file → the WAV copy: any format ffmpeg reads, mono 48 kHz, at most 5 s (a UI sound).
// The path goes as an argument after "-i" (never through a shell); "file:" keeps a name starting
// with "-" or holding ":" from being read as an option or a protocol.
function convertCmd(src, out) {
    return ["ffmpeg", "-v", "error", "-y", "-i", "file:" + src, "-t", "5", "-vn", "-ac", "1", "-ar", "48000",
        "-c:a", "pcm_s16le", "file:" + out];
}

// the name shown for a chosen file
function baseName(p) { const s = String(p || ""); return s.slice(s.lastIndexOf("/") + 1); }

if (typeof module !== "undefined") module.exports = { PACKS, EVENTS, packOf, eventOf, customWav, sourceOf, convertCmd, baseName };
