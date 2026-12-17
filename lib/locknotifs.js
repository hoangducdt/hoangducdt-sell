// 6.107: the notifications widget of the lock screen (modules/lock/LockSurface.qml): what came in since
// the screen locked, as much as the widget's "content" option lets through — show (summary and body),
// app (one row per app with its count) or count (one row, the total). Plain functions (no .pragma):
// also loaded by node for the tests.

// markup → plain text: entities decoded first, then tags removed until none is left (one pass leaves
// "<scr<b>ipt>"-like rests; decoding after it would turn "&lt;script&gt;" into a tag)
function _plain(s) {
    let t = String(s || "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&"), prev;
    do { prev = t; t = t.replace(/<[^<>]*>/g, ""); } while (t !== prev);
    return t.replace(/\s+/g, " ").trim();
}

// history: Notifs.history (newest first); since: ms when the lock came up; o: the widget's opts
// → { items: [{ ids, app, icon, entry, title, body, count, time }], total, more }
function rows(history, since, o) {
    const opt = o || {}, content = ["show", "app", "count"].indexOf(opt.content) >= 0 ? opt.content : "app";
    const max = Math.max(1, Math.min(8, Number(opt.max) || 4));
    const after = (Array.isArray(history) ? history : []).filter(h => h && Number(h.time) >= (Number(since) || 0));
    let items;
    if (content === "count")
        items = after.length ? [{ ids: after.map(h => h.id), app: "", icon: "", title: "", body: "", count: after.length, time: after[0].time }] : [];
    else if (content === "app") {
        const by = {};
        items = [];
        for (const h of after) {
            const k = h.appName || "";
            if (!by[k]) { by[k] = { ids: [], app: k, icon: h.appIcon || "", entry: h.desktopEntry || "", title: "", body: "", count: 0, time: h.time }; items.push(by[k]); }
            by[k].ids.push(h.id);
            by[k].count++;
        }
    } else
        items = after.map(h => ({ ids: [h.id], app: h.appName || "", icon: h.appIcon || "", entry: h.desktopEntry || "", title: _plain(h.summary), body: _plain(h.body), count: 1, time: h.time }));
    return { items: items.slice(0, max), total: after.length, more: Math.max(0, items.length - max) };
}

if (typeof module !== "undefined") module.exports = { rows };
