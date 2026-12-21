const GROUPS = [
    { id: "smileys", unicode: "Smileys & Emotion", label: "Cảm xúc", icon: "mood" },
    { id: "people", unicode: "People & Body", label: "Người", icon: "person" },
    { id: "nature", unicode: "Animals & Nature", label: "Động vật & thiên nhiên", icon: "pets" },
    { id: "food", unicode: "Food & Drink", label: "Ăn uống", icon: "restaurant" },
    { id: "travel", unicode: "Travel & Places", label: "Du lịch & địa điểm", icon: "flight" },
    { id: "activities", unicode: "Activities", label: "Hoạt động", icon: "sports_soccer" },
    { id: "objects", unicode: "Objects", label: "Đồ vật", icon: "lightbulb" },
    { id: "symbols", unicode: "Symbols", label: "Biểu tượng", icon: "category" },
    { id: "flags", unicode: "Flags", label: "Cờ", icon: "flag" },
    { id: "arrows", unicode: "", label: "Mũi tên", icon: "arrow_right_alt" },
    { id: "math", unicode: "", label: "Toán", icon: "function" },
    { id: "greek", unicode: "", label: "Chữ Hy Lạp", icon: "translate" },
    { id: "chars", unicode: "", label: "Ký hiệu", icon: "special_character" }
];
const RANGES = {
    arrows: [[0x2190, 0x21FF], [0x27F0, 0x27FF], [0x2900, 0x297F], [0x2B00, 0x2B2F]],
    math: [[0x00B1, 0x00B1], [0x00D7, 0x00D7], [0x00F7, 0x00F7], [0x2070, 0x209F], [0x2150, 0x218F], [0x2200, 0x22FF], [0x27C0, 0x27EF]],
    greek: [[0x0391, 0x03A9], [0x03B1, 0x03C9]],
    chars: [[0x00A1, 0x00BF], [0x2010, 0x205E], [0x20A0, 0x20C0], [0x2100, 0x214F], [0x2300, 0x23FF], [0x2500, 0x25FF], [0x2600, 0x26FF], [0x2700, 0x27BF]]
};
const MAX_RECENT = 48;

function tabs(recent) {
    return ((recent || []).length ? [{ id: "recent", label: "Gần đây", icon: "history" }] : []).concat(GROUPS);
}
const SEARCH_MAX = 400;
function pick(list, term, group, recent) {
    const words = String(term || "").toLowerCase().split(/\s+/).filter(w => w);
    if (words.length) { const out = []; for (const e of list) if (words.every(w => e[1].indexOf(w) >= 0) && out.push(e) >= SEARCH_MAX) break; return out; }
    if (group === "recent") return (recent || []).map(ch => list.find(e => e[0] === ch)).filter(e => e);
    const g = GROUPS.findIndex(x => x.id === group);
    return list.filter(e => e[2] === g && e[1].indexOf("skin tone") < 0);
}
function addRecent(recent, ch) { return [ch].concat((recent || []).filter(x => x !== ch)).slice(0, MAX_RECENT); }
function parseRecent(text) {
    try { const a = JSON.parse(text); return Array.isArray(a) ? a.filter(x => typeof x === "string").slice(0, MAX_RECENT) : []; } catch (e) { return []; }
}
if (typeof module !== "undefined") module.exports = { RANGES, GROUPS, MAX_RECENT, SEARCH_MAX, tabs, pick, addRecent, parseRecent };
