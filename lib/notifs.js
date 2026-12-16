// Per-app notification muting (no popup, no sound; history still kept).

function norm(s) {
    return String(s || "").trim().toLowerCase();
}

function isMuted(appName, list) {
    const n = norm(appName);
    if (!n || !Array.isArray(list)) return false;
    return list.some(x => norm(x) === n);
}

function toggleMuted(list, appName) {
    const cur = Array.isArray(list) ? list.slice() : [];
    const n = norm(appName);
    if (!n) return cur;
    return isMuted(appName, cur) ? cur.filter(x => norm(x) !== n) : cur.concat([String(appName).trim()]);
}

function knownApps(history, muted) {
    const seen = {};
    const out = [];
    const add = a => {
        const n = norm(a);
        if (n && !seen[n]) { seen[n] = true; out.push(String(a).trim()); }
    };
    (Array.isArray(history) ? history : []).forEach(h => add(h && h.appName));
    (Array.isArray(muted) ? muted : []).forEach(add);
    return out.sort((a, b) => norm(a).localeCompare(norm(b)));
}

// 6.90: a phone's notification mirrored by KDE Connect (its daemon names the phone in the hint
// x-kde-origin-name) → the phone's name; anything else → ""
function phoneDevice(appName, desktopEntry, hints) {
    const from = (String(appName || "") + " " + String(desktopEntry || "")).toLowerCase().replace(/[\s_-]/g, "");
    if (from.indexOf("kdeconnect") < 0) return "";
    const d = hints && typeof hints["x-kde-origin-name"] === "string" ? hints["x-kde-origin-name"].trim() : "";
    return d.slice(0, 60);
}

// History (newest first) → [{ key, app, items, latest, phone, muteApp }] grouped by app (case-insensitive);
// 6.90: a phone's notifications (h.device) by phone instead — app = its name, phone = true; muteApp is
// what the mute button mutes (the app that sent them: KDE Connect for a phone)
function groupByApp(history) {
    const map = {};
    const order = [];
    for (const h of Array.isArray(history) ? history : []) {
        const sender = String((h && h.appName) || "").trim() || "Hệ thống";
        const dev = h && typeof h.device === "string" ? h.device.trim() : "";
        const app = dev || sender;
        const k = dev ? "phone:" + norm(dev) : norm(app);
        if (!map[k]) { map[k] = { key: k, app: app, items: [], latest: h.time || 0, phone: !!dev, muteApp: sender }; order.push(k); }
        map[k].items.push(h);
        map[k].latest = Math.max(map[k].latest, h.time || 0);
    }
    return order.map(k => map[k]).sort((a, b) => b.latest - a.latest);
}

// Keyboard in the notification history (5.82): the rows on screen in order — a group shows its latest
// item, all of its items (up to 15) when expanded; groups as groupByApp, at most 12 (as the panel).
function navIds(groups, expanded) {
    const ids = [];
    for (const g of (groups || []).slice(0, 12))
        for (const r of groupRows(g, !!(expanded && expanded[g.key]))) if (r.kind === "item") ids.push(r.item.id);
    return ids;
}

// 6.116: a topic inside an app's group — the title folded, without its counts ("Alice (3)" = "alice",
// "3 new messages" = "12 new messages"): a chat's sender / channel, a mail's thread
function topicOf(h) {
    return _fold(h && h.summary).replace(/[0-9]+/g, " ").replace(/[()[\]]/g, " ").replace(/\s+/g, " ").trim();
}
// The rows of a group on screen (newest first within each): folded → its latest item; open → all of
// it (the group scrolls), and with two topics or more a header per topic (newest topic first:
// { kind: "topic", key, title (its latest title), ids }) before that topic's items ({ kind: "item", item }).
function groupRows(g, open) {
    // (through a Repeater's modelData, items is a QML sequence: Array.isArray is false)
    const items = g && g.items && g.items.length > 0 ? Array.prototype.slice.call(g.items) : [];
    if (!items.length) return [];
    if (!open) return [{ kind: "item", item: items[0] }];
    const map = {}, order = [];
    for (const it of items) {
        const k = topicOf(it);
        if (!map[k]) { map[k] = []; order.push(k); }
        map[k].push(it);
    }
    const rows = [];
    for (const k of order) {
        if (order.length > 1) rows.push({ kind: "topic", key: k, title: map[k][0].summary || "", ids: map[k].map(it => it.id) });
        for (const it of map[k]) rows.push({ kind: "item", item: it });
    }
    return rows;
}
// The selected row after a key: Up / Down step (no wrap), Home / End jump; a selection no longer on
// screen (dismissed) → the row now at its old place. sel: an id or null; returns an id or null.
function navMove(ids, sel, key, oldIndex) {
    if (!ids || !ids.length) return null;
    let i = ids.indexOf(sel);
    if (i < 0) i = Math.min(Math.max(0, oldIndex | 0), ids.length - 1);
    else if (key === "down") i = Math.min(ids.length - 1, i + 1);
    else if (key === "up") i = Math.max(0, i - 1);
    if (key === "home") i = 0;
    if (key === "end") i = ids.length - 1;
    return ids[i];
}

// Popup lifetime in ms (0 = stays until dismissed). urgency: 0 low · 1 normal · 2 critical.
// The app's own expireTimeout (> 0) wins when respectApp is on, except for critical ones.
function toastTimeout(urgency, appTimeout, cfg) {
    const c = cfg || {};
    if (urgency === 2) return Math.max(0, Number(c.critical) || 0);
    if (c.respectApp !== false && appTimeout > 0) return appTimeout;
    return urgency === 0 ? (Number(c.low) || 3000) : (Number(c.normal) || 5000);
}

const POSITIONS = ["top-right", "top-left", "top-center", "bottom-right", "bottom-left"];
function positionSpec(pos) {
    const p = POSITIONS.indexOf(pos) >= 0 ? pos : "top-right";
    const [v, h] = p.split("-");
    if (h === "center") return { top: v === "top", bottom: v === "bottom", left: false, right: false, edges: [v], from: v };
    return { top: v === "top", bottom: v === "bottom", left: h === "left", right: h === "right", edges: [v, h], from: h };
}

// The desktop-entry hint as an id ("org.gnome.Nautilus.desktop" → "org.gnome.Nautilus": the spec
// says without the suffix, some apps send it anyway)
function entryId(e) {
    return String(e || "").trim().replace(/\.desktop$/, "");
}
// The app's name: app_name, else (portal, some Electron/Qt apps send "") its desktop entry's Name,
// else the entry id
function displayName(appName, desktopEntry, entryName) {
    return String(appName || "").trim() || String(entryName || "").trim() || entryId(desktopEntry);
}
// What to draw: a real image (pixels, a file), then theme icon names to try in order — the
// "image://icon/<name>" the server makes from app_icon is only a name (a missing one drew the
// "missing icon" square), and the desktop entry's icon after it. None found: the bell.
function iconCandidates(image, appIcon, entryIcon) {
    const names = [];
    let img = "";
    const add = n => { n = String(n || "").trim(); if (n && names.indexOf(n) < 0) names.push(n); };
    // a file (absolute path or file://, also as the image-path hint image://icon//path) is a picture
    const file = n => /^\//.test(n) ? "file://" + n : /^file:\/\//.test(n) ? n : "";
    const im = String(image || "");
    if (im.indexOf("image://icon/") === 0) {
        const n = decodeURIComponent(im.slice(13));
        if (file(n)) img = file(n); else add(n);
    } else if (im) img = im;
    const ai = String(appIcon || "").trim();
    if (file(ai)) { if (!img) img = file(ai); }
    else add(ai);
    add(entryIcon);
    return { image: img, names };
}

// A popup dragged sideways (dx px, released at vx px/s, card `width`): "dismiss" past 40 % of the
// width, or on a quick flick (> 500 px/s the same way, after at least 24 px); else "back".
function swipe(dx, vx, width) {
    if (!(width > 0)) return "back";
    if (Math.abs(dx) > width * 0.4) return "dismiss";
    if (Math.abs(dx) >= 24 && Math.abs(vx) > 500 && Math.sign(vx) === Math.sign(dx)) return "dismiss";
    return "back";
}

// ── Rules (notifications.rules): [{ app?, match?, action: mute | drop | show, until? (ms) }] ──
// app: the app's name (case-insensitive) · match: text in the summary or body (case and diacritics
// ignored) · a rule needs at least one of them. First matching rule wins. mute: no popup / sound,
// kept in history · drop: not even kept · show: popup even with Do not disturb.
function _fold(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase(); }
const ACTIONS = ["mute", "drop", "show"];
function ruleFor(n, rules, now) {
    for (const r of Array.isArray(rules) ? rules : []) {
        if (!r || ACTIONS.indexOf(r.action) < 0 || (!r.app && !r.match)) continue;
        if (r.until && now >= r.until) continue;
        if (r.app && norm(r.app) !== norm(n.app)) continue;
        if (r.match && _fold(n.summary + "\n" + n.body).indexOf(_fold(r.match)) < 0) continue;
        return r;
    }
    return null;
}
// ── Editing the rules (Settings → Notifications) ──
// valid and not expired; the list saved back is always this one (expired rules clean themselves up)
function _valid(r) { return !!r && ACTIONS.indexOf(r.action) >= 0 && !!(r.app || r.match); }
function cleanRules(rules, now) {
    return (Array.isArray(rules) ? rules : []).filter(r => _valid(r) && !(r.until && now >= r.until));
}
// { app, match, action, minutes? } → the new list (the rule first: the newest wins), or null when
// it isn't a rule; one with the same app and text (case and diacritics ignored) is replaced
function addRule(rules, input, now) {
    const i = input || {}, r = {};
    const app = String(i.app || "").trim(), match = String(i.match || "").trim();
    if (app) r.app = app;
    if (match) r.match = match;
    r.action = i.action;
    if (i.minutes > 0) r.until = now + Math.round(i.minutes * 60000);
    if (!_valid(r)) return null;
    const same = x => norm(x.app) === norm(r.app) && _fold(x.match) === _fold(r.match);
    return [r].concat(cleanRules(rules, now).filter(x => !same(x)));
}
// the rule shown on the page (not its place: a timed rule ending while the page is open shifts every
// index — audit 4 R1#H3): every saved rule with the same app, text, action and end goes
function _same(a, b) { return !!a && !!b && (a.app || "") === (b.app || "") && (a.match || "") === (b.match || "") && a.action === b.action && (a.until || 0) === (b.until || 0); }
function removeRule(rules, rule, now) { return cleanRules(rules, now).filter(r => !_same(r, rule)); }
// minutes until a timed rule ends (rounded up); 0 for a rule without end
function minutesLeft(r, now) { return r && r.until ? Math.max(0, Math.ceil((r.until - now) / 60000)) : 0; }
// History → "mute this app for a while": the app's own mute rule (app only, no text) — its place in
// the cleaned list, or -1; toggleMuteFor adds one for `minutes` (first) or takes it away
function muteRuleFor(rules, app, now) {
    return cleanRules(rules, now).findIndex(r => r.action === "mute" && !r.match && norm(r.app) === norm(app));
}
function toggleMuteFor(rules, app, minutes, now) {
    const i = muteRuleFor(rules, app, now);
    return i >= 0 ? removeRule(rules, cleanRules(rules, now)[i], now) : addRule(rules, { app, action: "mute", minutes }, now);
}
// n: { app, summary, body, urgency 0–2 } · ctx: { dnd, muted (app list), autoDnd } → show | quiet | drop
function decide(n, rules, now, ctx) {
    if (n.urgency === 2) return "show";
    const r = ruleFor(n, rules, now);
    if (r && r.action === "drop") return "drop";
    if (r && r.action === "mute") return "quiet";
    if (r && r.action === "show") return "show";
    const c = ctx || {};
    if (isMuted(n.app, c.muted) || c.dnd || c.autoDnd) return "quiet";
    return "show";
}
// Do not disturb by itself: while recording / sharing the screen (notifications.dndWhileRecording,
// default on: they'd end up in the video), in fullscreen (notifications.dndFullscreen, default off)
function autoDnd(state, cfg) {
    const s = state || {}, c = cfg || {};
    return (!!s.recording && c.dndWhileRecording !== false) || (!!s.fullscreen && c.dndFullscreen === true) || !!s.quiet;
}

// Quiet hours (5.46): "HH:MM" → minutes of the day, or -1
function _hm(t) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ""));
    if (!m || +m[1] > 23 || +m[2] > 59) return -1;
    return +m[1] * 60 + +m[2];
}
// inside [from, to) — a window across midnight when to < from; from === to: none
function quietNow(date, from, to) {
    const a = _hm(from), b = _hm(to);
    if (a < 0 || b < 0 || a === b) return false;
    const n = date.getHours() * 60 + date.getMinutes();
    return a < b ? n >= a && n < b : n >= a || n < b;
}
// ms until the next start or end of the window (one timer to it, no polling); 0 = no window
function quietNextMs(date, from, to) {
    const a = _hm(from), b = _hm(to);
    if (a < 0 || b < 0 || a === b) return 0;
    const now = date.getHours() * 60 + date.getMinutes();
    const ahead = x => ((x - now + 1440) % 1440) || 1440;
    const min = Math.min(ahead(a), ahead(b));
    return min * 60000 - date.getSeconds() * 1000 - date.getMilliseconds();
}

// 6.7 DND for a while: minutes from now, or "morning" (the next `morning` HH:MM — quiet hours'
// end — else 07:00) → ms epoch; 0 = no limit. dndNext: the DND tile's side button steps.
function dndUntil(choice, now, morning) {
    if (choice === "morning") {
        const m = _hm(morning) >= 0 ? _hm(morning) : 7 * 60;
        const d = new Date(now);
        const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(m / 60), m % 60).getTime();
        return t > now ? t : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, Math.floor(m / 60), m % 60).getTime();
    }
    return typeof choice === "number" && isFinite(choice) && choice > 0 ? now + Math.min(choice, 1440) * 60000 : 0;
}
const DND_STEPS = [15, 60, "morning"];
function dndNext(cur) {
    const i = DND_STEPS.indexOf(cur);
    return DND_STEPS[(i + 1) % DND_STEPS.length];
}

// Notification body markup (untrusted, from any app over D-Bus) for a StyledText: only <b> <i> <u>
// <br> <p> and <a href="http(s)://…"> stay; every other "<" becomes text. A whitelist, not a filter
// of bad tags: `<im<img>g src=…>` beat the old one-pass <img> strip (remote image = IP + read time).
const SAFE_TAG = /^(<\/?(b|i|u|br|p)\s*\/?>|<a href="https?:\/\/[^"<>]*">|<\/a>)/i;
function safeBody(s) {
    s = String(s ?? "");
    let out = "";
    for (let i = 0; i < s.length; i++) {
        if (s[i] !== "<") { out += s[i]; continue; }
        const m = SAFE_TAG.exec(s.slice(i));
        if (m) { out += m[0]; i += m[0].length - 1; } else out += "&lt;";
    }
    return out;
}

// ── One-time codes (5.77): "Your verification code is 123 456" → "123456" (a Copy code button) ──
// Only with a code word nearby (summary or body, case and diacritics ignored), so prices, dates,
// times and phone numbers in ordinary messages are not offered. 4–8 digits, or 3+3 / 4+4 digits split by
// a space or a dash; a G-/code prefix is dropped. The candidate closest after a code word wins.
// ("pin" alone is also Vietnamese for battery: only "PIN code" / "mã PIN"; "#4821" is a number, not a
// code; mAh / Wh / MHz amounts and YYYYMMDD dates neither — audit 7 R1#M5)
const OTP_WORDS = /(\b(otp|2fa|mfa|passcode|one[- ]time|verification|verify|security code|login code|sign[- ]in code|auth(entication)? code|confirmation code|code|pin (code|number)|ma pin|ma xac (nhan|minh|thuc)|ma otp|ma dang nhap|ma bao mat|ma kich hoat)\b|验证码|校验码|动态码|确认码)/g;
const OTP_CODE = /(^|[^\d:./,$€£¥₫+#-])((?:[A-Z]-)?)(\d{3}[ -]\d{3}|\d{4}[ -]\d{4}|\d{4,8})(?!\d|[:.,/]\d|%|\s?(?:k|đ|d|vnd|usd|eur|\$|€|kg|km|mb|gb|ms|mah|wh|mhz|ghz|gio|phut|ngay|nam|h)\b)/gi;
// (audit 8 R5#F1: run in the UI thread for every card and history row, on text an app sends — only the
// start is read, where a code is; a tag ends at the next "<" too, so stripping is one pass)
const OTP_READ = 2000;
// 6.67: the action buttons of a notification (the "default" action is a click on the card, not a button),
// and the Nth of them (1-based; a number or its text — IPC "notifs action 2", keys 1–9): null if none
// (actions: an Array, or the QML list Quickshell gives — array-like, Array.isArray is false for it)
function buttonActions(actions) {
    const l = Array.isArray(actions) ? actions : actions && typeof actions === "object" && typeof actions.length === "number" ? Array.from(actions) : [];
    return l.filter(a => a && typeof a === "object" && a.identifier !== "default");
}
function actionAt(actions, n) {
    const t = String(n ?? "").trim();
    if (!/^[0-9]+$/.test(t)) return null;
    return buttonActions(actions)[parseInt(t, 10) - 1] ?? null;
}

function otpCode(summary, body) {
    // (tags out of a wider start first — one linear pass —, then the first OTP_READ characters of text:
    // a code after a long link / style tag stays in reach — audit 9 R5-L2)
    const plain = String(summary || "").slice(0, 300) + "\n" + String(body || "").slice(0, OTP_READ * 10).replace(/<[^<>]*>/g, " ").replace(/&nbsp;/g, " ").slice(0, OTP_READ);
    const folded = _fold(plain);   // codes are digits: folding (đ → d, marks dropped) keeps them
    const words = [];
    OTP_WORDS.lastIndex = 0;
    let w;
    while ((w = OTP_WORDS.exec(folded)) !== null) words.push(w.index + w[0].length);
    if (!words.length) return "";
    let best = null;
    OTP_CODE.lastIndex = 0;
    let m;
    while ((m = OTP_CODE.exec(folded)) !== null) {
        const at = m.index + m[1].length;
        const digits = m[3].replace(/[ -]/g, "");
        if (/^(19|20)\d\d$/.test(digits)) continue;          // a year
        if (/^(19|20)\d\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(digits)) continue;   // a date (YYYYMMDD)
        // distance to the nearest code word before it (after it counts double: "123456 is your code")
        let d = Infinity;
        for (const e of words) d = Math.min(d, at >= e ? at - e : (e - at) * 2);
        if (d > 80) continue;
        if (!best || d < best.d) best = { d, code: digits };
    }
    return best ? best.code : "";
}

// 6.20: the bar's bell chip — its icon and the count of notifications kept (99+ past 99)
function bell(dnd, count) {
    const n = Math.max(0, count | 0);
    return { icon: dnd ? "notifications_off" : n > 0 ? "notifications_unread" : "notifications", text: n > 99 ? "99+" : n > 0 ? String(n) : "" };
}

// 6.36: a task's progress sent in the standard "value" hint (0–100: a copy, a download, a build…) → the
// percentage, or -1 when there is none. While it runs (< 100) the popup stays up and redraws with each
// update (the app replaces the same notification); at 100 it times out as usual.
function progress(hints) {
    const v = hints ? hints.value : undefined;
    if (v === undefined || v === null || v === "") return -1;
    const n = Number(v);
    if (!Number.isFinite(n)) return -1;
    return Math.max(0, Math.min(100, Math.round(n)));
}
function running(hints) { const p = progress(hints); return p >= 0 && p < 100; }

// 6.59: the notification's own picture (its image hint — album art, a screenshot…) as an image URL,
// "" when the hint is a theme icon name. Shown large in the content when bigPicture() (an avatar,
// small, stays the icon).
function picture(image) {
    const im = String(image || "");
    if (!im) return "";
    if (im.indexOf("image://icon/") === 0) {
        const n = decodeURIComponent(im.slice(13));
        return /^\//.test(n) ? "file://" + n : /^file:\/\//.test(n) ? n : "";
    }
    return /^\//.test(im) ? "file://" + im : im;
}
function bigPicture(w, h) { return w >= 200 && h >= 100; }

if (typeof module !== "undefined") module.exports = { phoneDevice, buttonActions, actionAt, picture, bigPicture, bell, dndUntil, dndNext, navIds, topicOf, groupRows, navMove, otpCode, quietNow, quietNextMs, safeBody, decide, autoDnd, ruleFor, cleanRules, addRule, removeRule, minutesLeft, muteRuleFor, toggleMuteFor, swipe, entryId, displayName, iconCandidates, isMuted, toggleMuted, knownApps, groupByApp, toastTimeout, POSITIONS, positionSpec, progress, running };
