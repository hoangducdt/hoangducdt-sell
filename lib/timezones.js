// Time zone search for Settings → Ngày giờ (instead of a ~400-entry drop-down).

// "Asia/Ho_Chi_Minh" → "Ho Chi Minh · Asia"
function label(z) {
    const i = z.lastIndexOf("/");
    if (i < 0) return z.replace(/_/g, " ");
    return z.slice(i + 1).replace(/_/g, " ") + " · " + z.slice(0, i).replace(/_/g, " ");
}

// zones matching every word of q (city or region; "_" = space); a city starting with q comes first
function search(zones, q, limit) {
    // (Vietnamese spellings work too: "Hồ Chí Minh" → "ho chi minh")
    const fold = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase();
    const words = fold(q).replace(/_/g, " ").split(/\s+/).filter(w => w);
    if (!words.length) return [];
    const phrase = words.join(" ");
    const hits = [];
    for (const z of zones) {
        const s = z.toLowerCase().replace(/_/g, " ");
        if (!words.every(w => s.indexOf(w) >= 0)) continue;
        const city = s.slice(s.lastIndexOf("/") + 1);
        hits.push({ z, rank: city.startsWith(phrase) ? 0 : city.indexOf(phrase) >= 0 ? 1 : 2 });
    }
    hits.sort((a, b) => a.rank - b.rank);
    return hits.slice(0, limit || 8).map(h => h.z);
}

if (typeof module !== "undefined") module.exports = { label, search };
