// 6.115: the game desk (modules/gamehud/GameDesk.qml) — a floating panel while playing: clock +
// stopwatch, volume per app, the mic, Discord's mic / sound muted in one click, the notes. Pure — QML
// and node. Streams come as { id, sink (playback), muted, info: lib/audiostreams.js streamInfo }.

const MAX_APPS = 8;
const DISCORD = /discord|vesktop|webcord|armcord|legcord|dissent/i;

function isDiscord(info) { return !!info && (DISCORD.test(String(info.name || "")) || DISCORD.test(String(info.icon || ""))); }

// Discord's capture streams (its mic) and playback streams (what you hear); a side counts as muted
// when every stream of it is
function discord(streams) {
    const d = (streams || []).filter(x => isDiscord(x.info));
    const mic = d.filter(x => !x.sink), out = d.filter(x => x.sink);
    const all = l => l.length > 0 && l.every(x => x.muted);
    return { mic: mic.map(x => x.id), out: out.map(x => x.id), micMuted: all(mic), outMuted: all(out) };
}
// the playback streams, by name
function mixer(streams) {
    return (streams || []).filter(x => x.sink)
        .sort((a, b) => String(a.info.name).localeCompare(String(b.info.name))).slice(0, MAX_APPS);
}

if (typeof module !== "undefined") module.exports = { MAX_APPS, isDiscord, discord, mixer };
