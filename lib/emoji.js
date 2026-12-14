// The emoji picker (launcher ":"): its catalogue — Unicode's groups, in the order of emoji-test.txt —
// and what is listed for a search, a group or the recent ones. Data: assets/data/emoji.json,
// [[emoji, name, group index], …] (scripts/gen-emoji.js).
const GROUPS = [
    { id: "smileys", unicode: "Smileys & Emotion", label: "Cảm xúc", icon: "mood" },
    { id: "people", unicode: "People & Body", label: "Người", icon: "person" },
    { id: "nature", unicode: "Animals & Nature", label: "Động vật & thiên nhiên", icon: "pets" },
    { id: "food", unicode: "Food & Drink", label: "Ăn uống", icon: "restaurant" },
    { id: "travel", unicode: "Travel & Places", label: "Du lịch & địa điểm", icon: "flight" },
    { id: "activities", unicode: "Activities", label: "Hoạt động", icon: "sports_soccer" },
    { id: "objects", unicode: "Objects", label: "Đồ vật", icon: "lightbulb" },
    { id: "symbols", unicode: "Symbols", label: "Biểu tượng", icon: "category" },
    { id: "flags", unicode: "Flags", label: "Cờ", icon: "flag" }
];
const MAX_RECENT = 48;

// the tabs: the recent ones first, once there are any
function tabs(recent) {
    return ((recent || []).length ? [{ id: "recent", label: "Gần đây", icon: "history" }] : []).concat(GROUPS);
}
// a search: every emoji whose name has all its words, any group, skin tones too; none: the group's
// (the skin tones left out there: one hand, not six), or the recent ones, last used first
function pick(list, term, group, recent) {
    const words = String(term || "").toLowerCase().split(/\s+/).filter(w => w);
    if (words.length) return list.filter(e => words.every(w => e[1].indexOf(w) >= 0));
    if (group === "recent") return (recent || []).map(ch => list.find(e => e[0] === ch)).filter(e => e);
    const g = GROUPS.findIndex(x => x.id === group);
    return list.filter(e => e[2] === g && e[1].indexOf("skin tone") < 0);
}
function addRecent(recent, ch) { return [ch].concat((recent || []).filter(x => x !== ch)).slice(0, MAX_RECENT); }
function parseRecent(text) {
    try { const a = JSON.parse(text); return Array.isArray(a) ? a.filter(x => typeof x === "string").slice(0, MAX_RECENT) : []; } catch (e) { return []; }
}
if (typeof module !== "undefined") module.exports = { GROUPS, MAX_RECENT, tabs, pick, addRecent, parseRecent };
