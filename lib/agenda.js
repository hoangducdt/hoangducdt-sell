// 6.48: calendar & tasks in the launcher (prefix "%"). Rows: the open tasks of the scratch notes
// ("- [ ] …" lines, lib/todos.js — by priority, then due), then the coming events (lib/ics.js
// occurrences, by start; one already over is left out). Ticked tasks only show while searching.
// Enter ticks / unticks a task (one line of the notes changes) or opens an event's meeting link.
// In QML pass lib/todos.js as `td` (a .js library cannot import another in both QML and node).

const _Td = (typeof require !== "undefined") ? require("./todos.js") : null;

function items(notes, occs, term, now, td) {
    const T = td || _Td;
    const searching = String(term || "").trim() !== "";
    const tasks = T.sorted(T.parse(notes)).filter(t => searching || !t.done).map(t => {
        const m = T.meta(t.text);
        return { kind: "task", line: t.line, done: t.done, title: m.title, due: m.due, allDay: m.allDay, prio: m.prio };
    });
    const events = (occs || []).filter(o => o && (o.end || o.start) > now)
        .slice().sort((a, b) => a.start - b.start)
        .map(o => ({ kind: "event", title: o.title || "", location: o.location || "", start: o.start, end: o.end, allDay: !!o.allDay, link: o.link || "" }));
    return tasks.concat(events);
}
function hay(it) { return it.kind === "event" && it.location ? it.title + " " + it.location : it.title; }

function _p2(n) { return (n < 10 ? "0" : "") + n; }
function _dm(d) { return _p2(d.getDate()) + "/" + _p2(d.getMonth() + 1); }
function _hm(d) { return _p2(d.getHours()) + ":" + _p2(d.getMinutes()); }
// "14:00–15:00" today, "17/12 09:30–10:00" another day; all-day: "20/12", "18/12–20/12"
function when(o, now) {
    const s = new Date(o.start), e = new Date(o.end || o.start);
    if (o.allDay) {
        const last = new Date(e.getTime() - 1);
        return last.toDateString() !== s.toDateString() && e > s ? _dm(s) + "–" + _dm(last) : _dm(s);
    }
    const day = s.toDateString() === new Date(now).toDateString() ? "" : _dm(s) + " ";
    return day + _hm(s) + (o.end ? "–" + (e.toDateString() === s.toDateString() ? "" : _dm(e) + " ") + _hm(e) : "");
}

if (typeof module !== "undefined") module.exports = { items, hay, when };
