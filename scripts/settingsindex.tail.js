function _fold(s) {
    return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}

// → entries with a score (title > section/page > description), best first, max 30.
// tr: the UI translator; the translated text is searched too (English / Chinese UI)
function search(q, tr) {
    const both = x => tr ? x + " " + tr(x) : x;
    const words = _fold(q).trim().split(/\s+/).filter(w => w);
    if (!words.length) return [];
    const out = [];
    for (const e of ENTRIES) {
        const t = _fold(both(e.title)), d = _fold(both(e.desc)), s = _fold(both(e.section) + " " + both(e.page));
        let score = 0, ok = true;
        for (const w of words) {
            if (t.indexOf(w) >= 0) score += t.startsWith(w) ? 4 : 3;
            else if (s.indexOf(w) >= 0) score += 2;
            else if (d.indexOf(w) >= 0) score += 1;
            else { ok = false; break; }
        }
        if (ok) out.push(Object.assign({ score }, e));
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 30);
}

// where a search hit jumps: the row (none: the page top); `fallback` is the always-shown section
// heading of a row that may not exist / be shown (6.137); `within` is the group heading a twice-used
// row title sits under
function jumpTarget(e) {
    return { target: e.title === e.page ? "" : e.title, fallback: e.anchor ?? "", within: e.group ?? "" };
}

if (typeof module !== "undefined") module.exports = { ENTRIES, search, jumpTarget };
