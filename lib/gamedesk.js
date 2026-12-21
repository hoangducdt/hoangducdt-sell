const MAX_APPS = 8;
const DISCORD = /discord|vesktop|webcord|armcord|legcord|dissent/i;

function isDiscord(info) { return !!info && (DISCORD.test(String(info.name || "")) || DISCORD.test(String(info.icon || ""))); }

function discord(streams) {
    const d = (streams || []).filter(x => isDiscord(x.info));
    const mic = d.filter(x => !x.sink), out = d.filter(x => x.sink);
    const all = l => l.length > 0 && l.every(x => x.muted);
    return { mic: mic.map(x => x.id), out: out.map(x => x.id), micMuted: all(mic), outMuted: all(out) };
}
function mixer(streams) {
    return (streams || []).filter(x => x.sink)
        .sort((a, b) => String(a.info.name).localeCompare(String(b.info.name))).slice(0, MAX_APPS);
}

if (typeof module !== "undefined") module.exports = { MAX_APPS, isDiscord, discord, mixer };
