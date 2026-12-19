// 6.155.2: what a bar chip's hover drawer shows (components/BarInfo.qml → modules/bar/BarInfoDrawer.qml).
// A plain tooltip string is split into a title (its first line) and the lines under it; explicit rows
// ({ label, value, progress: 0–1 or < 0 = none, level: "ok" | "warn" | "high", note }) are cleaned up.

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
            list: !!r.list, // (in the card's fixed-height list: BarInfo.listSlots)
        };
    });
}

// the drawer has something to show
function hasContent(title, text, list) {
    return String(title ?? "").trim() !== "" || String(text ?? "").trim() !== "" || rows(list).length > 0;
}

if (typeof module !== "undefined") module.exports = { split, rows, hasContent };
