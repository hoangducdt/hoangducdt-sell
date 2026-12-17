// Local calendars: iCalendar (.ics) events and their occurrences in a time window. Covers what
// local calendars use: DATE / DATE-TIME (UTC "Z" or floating; TZID is read as local time), DTEND or
// DURATION, RRULE FREQ=DAILY|WEEKLY|MONTHLY|YEARLY with INTERVAL, COUNT, UNTIL, BYDAY (weekly days;
// monthly "2TU" / "-1FR"), EXDATE, RECURRENCE-ID overrides, STATUS:CANCELLED. Nothing is fetched.

const DAY = 86400000;
const WD = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function unescapeText(v) {
    return String(v).replace(/\\([\\;,nN])/g, (m, c) => (c === "n" || c === "N") ? "\n" : c);
}

// "20261203" | "20261203T090000" | "...Z" → { t: ms, allDay } | null
function parseTime(v, isDate) {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(String(v || "").trim());
    if (!m) return null;
    const y = +m[1], mo = +m[2] - 1, d = +m[3];
    if (!m[4]) return { t: new Date(y, mo, d).getTime(), allDay: true };
    if (isDate) return null;
    const h = +m[4], mi = +m[5], s = +m[6];
    return { t: m[7] ? Date.UTC(y, mo, d, h, mi, s) : new Date(y, mo, d, h, mi, s).getTime(), allDay: false };
}

function parseDuration(v) {
    const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(v || "").trim());
    if (!m) return null;
    const ms = ((+m[2] || 0) * 7 * DAY) + ((+m[3] || 0) * DAY) + ((+m[4] || 0) * 3600000) + ((+m[5] || 0) * 60000) + ((+m[6] || 0) * 1000);
    return m[1] === "-" ? -ms : ms;
}

function parseRule(v) {
    const r = {};
    for (const part of String(v).split(";")) {
        const i = part.indexOf("=");
        if (i > 0) r[part.slice(0, i).toUpperCase()] = part.slice(i + 1);
    }
    if (["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].indexOf(r.FREQ) < 0) return null;
    const until = r.UNTIL ? parseTime(r.UNTIL, false) : null;
    const byday = (r.BYDAY || "").split(",").map(x => /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(x.trim())).filter(x => x)
        .map(x => ({ n: x[1] ? +x[1] : 0, wd: WD.indexOf(x[2]) }));
    // (an all-day UNTIL is the whole day)
    return { freq: r.FREQ, interval: Math.max(1, +r.INTERVAL || 1), count: +r.COUNT || 0,
             until: until ? until.t + (until.allDay ? DAY - 1 : 0) : 0, byday: byday };
}

// split "NAME;P=V;P2=\"a:b\":value" outside quotes
function splitLine(line) {
    let q = false;
    for (let i = 0; i < line.length; i++) {
        const c = line.charAt(i);
        if (c === "\"") q = !q;
        else if (c === ":" && !q) {
            const head = line.slice(0, i).split(";");
            const params = {};
            for (const p of head.slice(1)) { const k = p.indexOf("="); if (k > 0) params[p.slice(0, k).toUpperCase()] = p.slice(k + 1); }
            return { name: head[0].toUpperCase(), params: params, value: line.slice(i + 1) };
        }
    }
    return null;
}

function parse(text) {
    const lines = String(text || "").replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
    const out = [];
    let cur = null;
    for (const raw of lines) {
        if (raw === "BEGIN:VEVENT") { cur = { exdates: [] }; continue; }
        if (raw === "END:VEVENT") {
            if (cur && cur.start && cur.status !== "CANCELLED") {
                const s = cur.start;
                let end = cur.end ? cur.end.t : (cur.duration !== undefined && cur.duration !== null ? s.t + cur.duration : (s.allDay ? s.t + DAY : s.t));
                if (end < s.t) end = s.t;
                out.push({ uid: cur.uid || "", title: cur.title || "", location: cur.location || "", start: s.t, end: end, allDay: s.allDay,
                           link: meetingLink(cur),
                           rule: cur.rule || null, exdates: cur.exdates, recurrenceId: cur.recurrenceId || 0 });
            }
            cur = null;
            continue;
        }
        if (!cur) continue;
        const p = splitLine(raw);
        if (!p) continue;
        const isDate = p.params.VALUE === "DATE";
        switch (p.name) {
        case "UID": cur.uid = p.value; break;
        case "SUMMARY": cur.title = unescapeText(p.value); break;
        case "LOCATION": cur.location = unescapeText(p.value); break;
        case "DESCRIPTION": cur.description = unescapeText(p.value); break;
        case "URL": cur.url = p.value.trim(); break;
        case "STATUS": cur.status = p.value.toUpperCase(); break;
        case "DTSTART": cur.start = parseTime(p.value, isDate); break;
        case "DTEND": cur.end = parseTime(p.value, isDate); break;
        case "DURATION": cur.duration = parseDuration(p.value); break;
        case "RRULE": cur.rule = parseRule(p.value); break;
        case "EXDATE": for (const v of p.value.split(",")) { const t = parseTime(v, isDate); if (t) cur.exdates.push(t.t); } break;
        case "RECURRENCE-ID": { const t = parseTime(p.value, isDate); if (t) cur.recurrenceId = t.t; break; }
        }
    }
    return out;
}

function withTime(d, base) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), base.getHours(), base.getMinutes(), base.getSeconds()).getTime();
}

// the n-th (1-based; negative from the end) weekday `wd` of month (y, mo), or 0
function nthWeekday(y, mo, wd, n) {
    const days = new Date(y, mo + 1, 0).getDate();
    const hits = [];
    for (let d = 1; d <= days; d++) if (new Date(y, mo, d).getDay() === wd) hits.push(d);
    const d = n > 0 ? hits[n - 1] : hits[hits.length + n];
    return d || 0;
}

// start times of an event's occurrences that end after `from` and start before `to`, in order
// (COUNT counts every occurrence since DTSTART); at most `cap`
function starts(ev, from, to, cap) {
    const r = ev.rule, base = new Date(ev.start), out = [], len = Math.max(ev.end - ev.start, 1);
    if (!r) return [ev.start];
    let n = 0;
    const push = t => {
        if (t < ev.start) return true;
        if ((r.until && t > r.until) || t >= to || out.length >= cap) return false;
        n++;
        if (t + len > from) out.push(t);
        return !(r.count && n >= r.count);
    };
    for (let i = 0; i < 100000; i++) {
        let ts = [];
        if (r.freq === "DAILY") {
            ts = [withTime(new Date(base.getFullYear(), base.getMonth(), base.getDate() + i * r.interval), base)];
        } else if (r.freq === "WEEKLY") {
            const monday = new Date(base.getFullYear(), base.getMonth(), base.getDate() - (base.getDay() + 6) % 7 + i * 7 * r.interval);
            const wds = r.byday.length ? r.byday.map(b => b.wd) : [base.getDay()];
            ts = wds.map(wd => (wd + 6) % 7).sort((a, b) => a - b)
                .map(k => withTime(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + k), base));
        } else if (r.freq === "MONTHLY") {
            const y = base.getFullYear(), mo = base.getMonth() + i * r.interval;
            const first = new Date(y, mo, 1);
            if (r.byday.length) {
                ts = r.byday.map(b => nthWeekday(first.getFullYear(), first.getMonth(), b.wd, b.n || 1)).filter(d => d)
                    .sort((a, b) => a - b).map(d => withTime(new Date(first.getFullYear(), first.getMonth(), d), base));
            } else if (base.getDate() <= new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) {
                ts = [withTime(new Date(first.getFullYear(), first.getMonth(), base.getDate()), base)];
            }
        } else {
            const y = base.getFullYear() + i * r.interval;
            const d = new Date(y, base.getMonth(), base.getDate());
            if (d.getMonth() === base.getMonth()) ts = [withTime(d, base)];
        }
        if (ts.length && ts[0] >= to) break;
        for (const t of ts) if (!push(t)) return out;
    }
    return out;
}

function occurrences(events, from, to, max) {
    const moved = {};
    for (const e of events) if (e.recurrenceId) moved[e.uid + "@" + e.recurrenceId] = true;
    const out = [];
    for (const e of events) {
        const len = e.end - e.start;
        const ex = {};
        for (const t of e.exdates) ex[t] = true;
        for (const s of starts(e, from, to, max + 100)) {
            if (ex[s] || (!e.recurrenceId && e.rule && moved[e.uid + "@" + s])) continue;
            if (s + Math.max(len, 1) > from && s < to)
                out.push({ uid: e.uid, title: e.title, location: e.location, start: s, end: s + len, allDay: e.allDay, link: e.link || "", color: e.color || "" });
        }
    }
    out.sort((a, b) => a.start - b.start || (b.allDay ? 1 : 0) - (a.allDay ? 1 : 0));
    return out.slice(0, max);
}

// The event's online meeting (N2): the first https link whose host is a meeting service's own — opened by
// the reminder's button, so nothing else (plain http, a look-alike host, a provider name in a path) counts.
const MEETING_HOSTS = [/^meet\.google\.com$/, /^([a-z0-9-]+\.)*zoom\.us$/, /^teams\.microsoft\.com$/, /^teams\.live\.com$/,
    /^meet\.jit\.si$/, /^([a-z0-9-]+\.)*webex\.com$/];
function meetingLink(ev) {
    const e = ev || {};
    for (const field of [e.url, e.location, e.description]) {
        for (const m of String(field || "").match(/https:\/\/[^\s<>"'\\]+/g) || []) {
            const u = m.replace(/[.,;:!?)\]]+$/, "");
            const host = /^https:\/\/([^\/?#:@]+)(?::\d+)?(?:[\/?#]|$)/.exec(u);
            if (host && MEETING_HOSTS.some(r => r.test(host[1].toLowerCase()))) return u;
        }
    }
    return "";
}

// Reminders `lead` minutes before a timed event (calendar.remindMinutes, 0 = off): the occurrences due now
// (start within lead, not started yet, not reminded before: fired[reminderKey]) and when the next one is
// due (ms, 0 = none in the list) — the service sleeps until then instead of polling.
// (an event without UID is keyed by its title: they all shared "@<start>" before)
function reminderKey(o) { return (o.uid || "title:" + (o.title || "")) + "@" + o.start; }
// The reminded set is kept in the state folder (a shell restart must not remind again): occurrences that
// started more than a day ago are dropped, and anything not shaped "<key>@<start ms>" is ignored.
function _firedPrune(o, now) {
    const out = {};
    if (!o || typeof o !== "object" || Array.isArray(o)) return out;
    for (const k of Object.keys(o)) {
        const m = /@(-?\d+)$/.exec(k);
        if (o[k] === true && m && Number(m[1]) > now - 86400000) out[k] = true;
    }
    return out;
}
function firedParse(text, now) { try { return _firedPrune(JSON.parse(String(text)), now); } catch (e) { return {}; } }
function firedSerialize(fired, now) { return JSON.stringify(_firedPrune(fired, now)); }
function reminders(occs, now, lead, fired) {
    const ms = Math.max(0, Number(lead) || 0) * 60000;
    if (!ms) return { due: [], next: 0 };
    const due = [];
    let next = 0;
    for (const o of occs || []) {
        if (o.allDay || o.start <= now || (fired || {})[reminderKey(o)]) continue;
        const at = o.start - ms;
        if (at <= now) due.push(o);
        else if (!next || at < next) next = at;
    }
    return { due, next };
}

function pad(n) { return (n < 10 ? "0" : "") + n; }
function dayKey(t) {
    const d = new Date(t);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}
// { "YYYY-MM-DD": [occurrence…] } for every local day an occurrence touches (end exclusive)
function dayKeys(occs) {
    const map = {};
    for (const o of occs) {
        const last = Math.max(o.start, o.end - 1);
        for (let d = new Date(o.start); d.getTime() <= last; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
            const k = dayKey(d.getTime());
            (map[k] = map[k] || []).push(o);
            if (Object.keys(map).length > 400) return map;
        }
    }
    return map;
}

// configured folders → absolute paths ("~/" = home); relative, "..", empty and non-strings dropped
function expandDirs(paths, home) {
    const out = [];
    for (const p of paths || []) {
        if (typeof p !== "string" || !p) continue;
        const a = p.indexOf("~/") === 0 ? home + p.slice(1) : p;
        if (a.charAt(0) === "/" && a.split("/").indexOf("..") < 0 && out.indexOf(a) < 0) out.push(a);
    }
    return out;
}
// every .ics under the folders (links followed, 4 levels, < 4 MB each), concatenated on stdout
// one event as a .ics file (one event per file, as vdirsyncer / khal keep them). ev = { title,
// day: Date, from: minutes after midnight | null (all day), to: minutes | null (→ one hour), location }
function escapeText(v) {
    return String(v || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}
function stamp(d, utc) {
    const g = utc ? ["getUTCFullYear", "getUTCMonth", "getUTCDate", "getUTCHours", "getUTCMinutes", "getUTCSeconds"]
                  : ["getFullYear", "getMonth", "getDate", "getHours", "getMinutes", "getSeconds"];
    return d[g[0]]() + pad(d[g[1]]() + 1) + pad(d[g[2]]()) + "T" + pad(d[g[3]]()) + pad(d[g[4]]()) + pad(d[g[5]]()) + (utc ? "Z" : "");
}
function newEvent(ev, uid, nowMs) {
    const y = ev.day.getFullYear(), mo = ev.day.getMonth(), d = ev.day.getDate();
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//hoangducdt-sell//calendar//EN", "BEGIN:VEVENT",
                   "UID:" + uid, "DTSTAMP:" + stamp(new Date(nowMs), true), "SUMMARY:" + escapeText(ev.title)];
    if (ev.from === null || ev.from === undefined) {
        const day = x => x.getFullYear() + pad(x.getMonth() + 1) + pad(x.getDate());
        lines.push("DTSTART;VALUE=DATE:" + day(new Date(y, mo, d)), "DTEND;VALUE=DATE:" + day(new Date(y, mo, d + 1)));
    } else {
        const to = (ev.to === null || ev.to === undefined || ev.to <= ev.from) ? ev.from + 60 : ev.to;
        lines.push("DTSTART:" + stamp(new Date(y, mo, d, 0, ev.from), false), "DTEND:" + stamp(new Date(y, mo, d, 0, to), false));
    }
    if (ev.location) lines.push("LOCATION:" + escapeText(ev.location));
    lines.push("END:VEVENT", "END:VCALENDAR");
    return lines.join("\r\n") + "\r\n";
}
// write `text` to <dir>/<uid>.ics (created; via a temp file, so a reader never sees half a file)
function writeArgv(dir, uid, text) {
    const d = String(dir || "");
    if (d.charAt(0) !== "/" || d.split("/").indexOf("..") >= 0 || !/^[A-Za-z0-9_-]+$/.test(String(uid || ""))) return null;
    return ["sh", "-c", 't="$1/.$2.tmp.$$"; mkdir -p "$1" && printf "%s" "$3" > "$t" && mv -f "$t" "$1/$2.ics" || { rm -f "$t"; exit 1; }', "sh", d, uid, text];
}

function readArgv(dirs) {
    return ["sh", "-c", 'for d; do [ -d "$d" ] && find -L "$d" -maxdepth 4 -type f -name \'*.ics\' -size -4M -exec awk 1 {} + 2>/dev/null; done; true',
            "sh"].concat(dirs);
}

if (typeof module !== "undefined")
    module.exports = { meetingLink, reminders, reminderKey, firedParse, firedSerialize, parse, occurrences, dayKeys, dayKey, parseDuration, expandDirs, readArgv, newEvent, writeArgv };
