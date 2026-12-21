function label(z) {
    const i = z.lastIndexOf("/");
    if (i < 0) return z.replace(/_/g, " ");
    return z.slice(i + 1).replace(/_/g, " ") + " · " + z.slice(0, i).replace(/_/g, " ");
}

function search(zones, q, limit) {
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
