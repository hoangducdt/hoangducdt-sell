// Synced lyrics (LRC) from lrclib.net for the media panel / music widget.

function parseLrc(text) {
    const out = [];
    for (const raw of String(text || "").split(/\r?\n/)) {
        const tags = [];
        let rest = raw, m;
        const re = /^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/;
        while ((m = re.exec(rest)) !== null) {
            const frac = m[3] ? Number("0." + m[3]) : 0;
            tags.push(Number(m[1]) * 60 + Number(m[2]) + frac);
            rest = rest.slice(m[0].length);
        }
        if (!tags.length) continue;
        const t = rest.trim();
        for (const x of tags) out.push({ t: Math.round(x * 1000) / 1000, text: t });
    }
    return out.sort((a, b) => a.t - b.t);
}

function lineAt(lines, pos) {
    let lo = 0, hi = (lines || []).length - 1, ans = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (lines[mid].t <= pos) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans;
}

// 6.125: the bar's music module — the current synced line, else (before the first line, an empty /
// instrumental line, no synced lyrics) the title
function barLine(lines, index, title) {
    const l = lines && index >= 0 && index < lines.length ? lines[index] : null;
    const t = l ? String(l.text || "").trim().split(/\s+/).filter(w => w).join(" ") : "";
    return t !== "" ? t : title;
}

function cleanTitle(s) {
    return String(s || "")
        .replace(/\s*[\(\[][^\)\]]*[\)\]]/g, "")
        .replace(/\s+(ft\.|feat\.|featuring)\s.*$/i, "")
        .replace(/\s*\|.*$/, "")
        .trim();
}

function queryUrl(artist, title, duration) {
    const q = ["artist_name=" + encodeURIComponent(artist || ""), "track_name=" + encodeURIComponent(cleanTitle(title))];
    if (duration > 0) q.push("duration=" + Math.round(duration));
    return "https://lrclib.net/api/get?" + q.join("&");
}

function searchUrl(artist, title) {
    return "https://lrclib.net/api/search?q=" + encodeURIComponent((artist ? artist + " " : "") + cleanTitle(title));
}

if (typeof module !== "undefined") module.exports = { barLine, parseLrc, lineAt, cleanTitle, queryUrl, searchUrl };
