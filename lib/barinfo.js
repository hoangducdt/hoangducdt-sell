function split(text) {
    const lines = String(text ?? "").split("\n").map(l => l.trim()).filter(l => l !== "");
    return { title: lines.length ? lines[0] : "", body: lines.slice(1).join("\n") };
}

function rows(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(r => r && (r.label || r.value)).map(r => {
        const p = Number(r.progress);
        return {
            label: String(r.label ?? ""), value: String(r.value ?? ""),
            progress: isFinite(p) && p >= 0 ? Math.min(1, p) : -1,
            level: r.level === "high" || r.level === "warn" ? r.level : "ok",
            note: String(r.note ?? ""),
            list: !!r.list,
        };
    });
}

function hasContent(title, text, list) {
    return String(title ?? "").trim() !== "" || String(text ?? "").trim() !== "" || rows(list).length > 0;
}

if (typeof module !== "undefined") module.exports = { split, rows, hasContent };
