// Task lines in the scratch notes (5.45): "- [ ] task" / "- [x] task" (also * or +, any indent) are
// shown as checkboxes under the notes; a click flips that one line in the text — the notes file
// stays plain Markdown.

const RE = /^(\s*[-*+]\s+\[)([ xX])(\]\s+)(.*)$/;

// → [{ line (index in the text), done, text }]
function parse(text) {
    const out = [];
    String(text || "").split("\n").forEach((l, i) => {
        const m = RE.exec(l);
        if (m && m[4].trim()) out.push({ line: i, done: m[2] !== " ", text: m[4].trim() });
    });
    return out;
}

// the text with line `line` ticked / unticked (any other line, or a line that is no task: unchanged)
function toggle(text, line) {
    const lines = String(text || "").split("\n");
    const m = RE.exec(lines[line] || "");
    if (!m) return String(text || "");
    lines[line] = m[1] + (m[2] === " " ? "x" : " ") + m[3] + m[4];
    return lines.join("\n");
}

// ── 6.35: due time and priority, kept in the task text: "!! call the bank @2026-12-20 15:00"
// ("!" … "!!!" first = priority 1–3; "@YYYY-MM-DD[ HH:MM]" last = due; a date alone = 09:00) ──
const DAY = 86400000;
const DUE_RE = /\s@(\d{4})-(\d\d)-(\d\d)(?: (\d\d):(\d\d))?$/;
const PRIO_RE = /^(!{1,3})\s+/;
function _p2(n) { return (n < 10 ? "0" : "") + n; }
function _fmt(d, withTime) {
    return d.getFullYear() + "-" + _p2(d.getMonth() + 1) + "-" + _p2(d.getDate()) + (withTime ? " " + _p2(d.getHours()) + ":" + _p2(d.getMinutes()) : "");
}

function meta(text) {
    let t = String(text || "").trim(), prio = 0, due = 0, allDay = false;
    const p = PRIO_RE.exec(t);
    if (p) { prio = p[1].length; t = t.slice(p[0].length); }
    const m = DUE_RE.exec(" " + t);
    if (m) {
        allDay = m[4] === undefined;
        due = new Date(+m[1], +m[2] - 1, +m[3], allDay ? 9 : +m[4], allDay ? 0 : +m[5]).getTime();
        t = (" " + t).slice(0, m.index).trim();
    }
    return { title: t, due, allDay, prio };
}

// "[!..] [when >] task" → a task line, or null. when: "in 5d|2h|30m", "tomorrow" / "mai",
// "at 15:00" / "at 9" / "9:30", "2026-12-24" — together ("in 5d at 15:00"); anything else: no due
function quick(input, now) {
    let s = String(input || "").trim(), prio = "";
    const p = PRIO_RE.exec(s);
    if (p) { prio = p[1] + " "; s = s.slice(p[0].length); }
    let when = "", title = s;
    const gt = s.indexOf(">");
    if (gt >= 0) { when = s.slice(0, gt).trim().toLowerCase(); title = s.slice(gt + 1).trim(); }
    if (!title) return null;
    let date = null, time = null, offset = 0, known = when !== "";
    // (an exec loop, not matchAll: the QML engine may not have it)
    const re = /in\s+(\d+)\s*([dhm])|(\d{4})-(\d\d)-(\d\d)|(tomorrow|mai)|(?:at\s+)?(\d{1,2})(?::(\d\d))?(?=\s|$)|(\S+)/g;
    for (let m = re.exec(when); m; m = re.exec(when)) {
        if (m[1]) offset += +m[1] * (m[2] === "d" ? DAY : m[2] === "h" ? 3600000 : 60000);
        else if (m[3]) date = new Date(+m[3], +m[4] - 1, +m[5]);
        else if (m[6]) { const d = new Date(now); date = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); }
        else if (m[7] !== undefined && +m[7] < 24 && (m[8] === undefined || +m[8] < 60)) time = [+m[7], m[8] ? +m[8] : 0];
        else if (m[0] !== "at") known = false;
    }
    let due = "";
    if (known) {
        if (offset) {
            const d = new Date(now + offset);
            if (time) d.setHours(time[0], time[1], 0, 0);
            due = _fmt(d, true);
        } else if (date) {
            if (time) date.setHours(time[0], time[1]);
            due = _fmt(date, !!time);
        } else if (time) {
            const n = new Date(now), d = new Date(n.getFullYear(), n.getMonth(), n.getDate(), time[0], time[1]);
            if (d.getTime() <= now) d.setDate(d.getDate() + 1);
            due = _fmt(d, true);
        }
    }
    return "- [ ] " + prio + title + (due ? " @" + due : "");
}

// tasks (parse) in the order shown: not done first, higher priority, sooner due (none last), as written
function sorted(tasks) {
    return (tasks || []).map((t, i) => ({ t, i, m: meta(t.text) }))
        .sort((a, b) => (a.t.done - b.t.done) || (b.m.prio - a.m.prio) || ((a.m.due || Infinity) - (b.m.due || Infinity)) || (a.i - b.i))
        .map(x => x.t);
}

function remindKey(m) { return m.title + "@" + m.due; }
// → { due: [meta of tasks due now, not reminded yet, at most a day late], next: the soonest later due, 0 none }
function reminders(tasks, now, fired) {
    const due = [];
    let next = 0;
    for (const t of tasks || []) {
        if (t.done) continue;
        const m = meta(t.text);
        if (!m.due) continue;
        if (m.due <= now) { if (now - m.due < DAY && !(fired || {})[remindKey(m)]) due.push(m); }
        else if (!next || m.due < next) next = m.due;
    }
    return { due, next };
}

function dueLabel(due, allDay, now) {
    const d = new Date(due), n = new Date(now);
    const sameDay = d.toDateString() === n.toDateString();
    const hm = _p2(d.getHours()) + ":" + _p2(d.getMinutes()), dm = _p2(d.getDate()) + "/" + _p2(d.getMonth() + 1);
    return { text: sameDay && !allDay ? hm : dm + (allDay ? "" : " " + hm),
             overdue: allDay ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() <= now : due < now };
}

if (typeof module !== "undefined") module.exports = { parse, toggle, meta, quick, sorted, reminders, remindKey, dueLabel };
