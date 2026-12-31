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

function phoneDevice(appName, desktopEntry, hints) {
    const from = (String(appName || "") + " " + String(desktopEntry || "")).toLowerCase().replace(/[\s_-]/g, "");
    if (from.indexOf("kdeconnect") < 0) return "";
    const d = hints && typeof hints["x-kde-origin-name"] === "string" ? hints["x-kde-origin-name"].trim() : "";
    return d.slice(0, 60);
}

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

function navIds(groups, expanded) {
    const ids = [];
    for (const g of (groups || []).slice(0, 12))
        for (const r of groupRows(g, !!(expanded && expanded[g.key]))) if (r.kind === "item") ids.push(r.item.id);
    return ids;
}

function topicOf(h) {
    return _fold(h && h.summary).replace(/[0-9]+/g, " ").replace(/[()[\]]/g, " ").replace(/\s+/g, " ").trim();
}
function groupRows(g, open) {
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

function entryId(e) {
    return String(e || "").trim().replace(/\.desktop$/, "");
}
function displayName(appName, desktopEntry, entryName) {
    return String(appName || "").trim() || String(entryName || "").trim() || entryId(desktopEntry);
}
function iconCandidates(image, appIcon, entryIcon) {
    const names = [];
    let img = "";
    const add = n => { n = String(n || "").trim(); if (n && names.indexOf(n) < 0) names.push(n); };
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

function swipe(dx, vx, width) {
    if (!(width > 0)) return "back";
    if (Math.abs(dx) > width * 0.4) return "dismiss";
    if (Math.abs(dx) >= 24 && Math.abs(vx) > 500 && Math.sign(vx) === Math.sign(dx)) return "dismiss";
    return "back";
}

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
function _valid(r) { return !!r && ACTIONS.indexOf(r.action) >= 0 && !!(r.app || r.match); }
function cleanRules(rules, now) {
    return (Array.isArray(rules) ? rules : []).filter(r => _valid(r) && !(r.until && now >= r.until));
}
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
function _same(a, b) { return !!a && !!b && (a.app || "") === (b.app || "") && (a.match || "") === (b.match || "") && a.action === b.action && (a.until || 0) === (b.until || 0); }
function removeRule(rules, rule, now) { return cleanRules(rules, now).filter(r => !_same(r, rule)); }
function minutesLeft(r, now) { return r && r.until ? Math.max(0, Math.ceil((r.until - now) / 60000)) : 0; }
function muteRuleFor(rules, app, now) {
    return cleanRules(rules, now).findIndex(r => r.action === "mute" && !r.match && norm(r.app) === norm(app));
}
function toggleMuteFor(rules, app, minutes, now) {
    const i = muteRuleFor(rules, app, now);
    return i >= 0 ? removeRule(rules, cleanRules(rules, now)[i], now) : addRule(rules, { app, action: "mute", minutes }, now);
}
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
function autoReasons(state, cfg) {
    const s = state || {}, c = cfg || {}, out = [];
    if (c.dndWhileRecording !== false) {
        if (s.recording) out.push("recording");
        for (const id of s.sharing || []) out.push("sharing#" + id);
        if (s.mirror) out.push("mirror");
    }
    if (s.fullscreen && c.dndFullscreen === true) out.push("fullscreen");
    if (s.quiet) out.push("quiet");
    return out;
}
function autoDnd(state, cfg) { return autoReasons(state, cfg).length > 0; }
function keepSkips(skips, reasons) { return (skips || []).filter(r => (reasons || []).includes(r)); }
function withoutSkipped(reasons, skips) { return (reasons || []).filter(r => !(skips || []).includes(r)); }
const REASONS = { recording: "Tạm im vì đang quay màn hình", mirror: "Tạm im vì đang phản chiếu màn hình", fullscreen: "Tạm im vì đang toàn màn hình", quiet: "Tạm im vì đang trong giờ yên lặng" };
function reasonText(reason, apps) {
    if (!/^sharing(#|$)/.test(reason || "")) return { text: REASONS[reason] || "", arg: "" };
    const arg = (apps || []).filter(a => a && a !== "?").join(", ");
    return { text: arg ? "Tạm im vì %1 đang chia sẻ màn hình" : "Tạm im vì có ứng dụng đang chia sẻ màn hình", arg };
}

function reasonTexts(reasons, apps) {
    const seen = new Set();
    return (reasons || []).map(r => reasonText(r, apps)).filter(r => r.text && !seen.has(r.text) && seen.add(r.text));
}

function _hm(t) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ""));
    if (!m || +m[1] > 23 || +m[2] > 59) return -1;
    return +m[1] * 60 + +m[2];
}
function quietNow(date, from, to) {
    const a = _hm(from), b = _hm(to);
    if (a < 0 || b < 0 || a === b) return false;
    const n = date.getHours() * 60 + date.getMinutes();
    return a < b ? n >= a && n < b : n >= a || n < b;
}
function quietNextMs(date, from, to) {
    const a = _hm(from), b = _hm(to);
    if (a < 0 || b < 0 || a === b) return 0;
    const now = date.getHours() * 60 + date.getMinutes();
    const ahead = x => ((x - now + 1440) % 1440) || 1440;
    const min = Math.min(ahead(a), ahead(b));
    return min * 60000 - date.getSeconds() * 1000 - date.getMilliseconds();
}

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

const OTP_WORDS = /(\b(otp|2fa|mfa|passcode|one[- ]time|verification|verify|security code|login code|sign[- ]in code|auth(entication)? code|confirmation code|code|pin (code|number)|ma pin|ma xac (nhan|minh|thuc)|ma otp|ma dang nhap|ma bao mat|ma kich hoat)\b|验证码|校验码|动态码|确认码)/g;
const OTP_CODE = /(^|[^\d:./,$€£¥₫+#-])((?:[A-Z]-)?)(\d{3}[ -]\d{3}|\d{4}[ -]\d{4}|\d{4,8})(?!\d|[:.,/]\d|%|\s?(?:k|đ|d|vnd|usd|eur|\$|€|kg|km|mb|gb|ms|mah|wh|mhz|ghz|gio|phut|ngay|nam|h)\b)/gi;
const OTP_READ = 2000;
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
    const plain = String(summary || "").slice(0, 300) + "\n" + String(body || "").slice(0, OTP_READ * 10).replace(/<[^<>]*>/g, " ").replace(/&nbsp;/g, " ").slice(0, OTP_READ);
    const folded = _fold(plain);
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
        if (/^(19|20)\d\d$/.test(digits)) continue;
        if (/^(19|20)\d\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(digits)) continue;
        let d = Infinity;
        for (const e of words) d = Math.min(d, at >= e ? at - e : (e - at) * 2);
        if (d > 80) continue;
        if (!best || d < best.d) best = { d, code: digits };
    }
    return best ? best.code : "";
}

const DND_WAYS = { bell: "Chuột phải vào chuông", key: "Phím tắt hoặc lệnh", panel: "Bảng hệ thống", list: "Danh sách thông báo", launcher: "Trình khởi chạy", settings: "Cài đặt", ai: "Trợ lý AI", game: "Chế độ chơi game", focus: "Chế độ tập trung" };
function dndWay(way) { return Object.prototype.hasOwnProperty.call(DND_WAYS, way) ? DND_WAYS[way] : ""; }
function muteButton(muted) { return muted ? { icon: "notifications_off", tip: "Bật lại thông báo của ứng dụng này" } : { icon: "notifications", tip: "Tắt tiếng ứng dụng này 1 giờ" }; }
function bell(dnd, count) {
    const n = Math.max(0, count | 0);
    return { icon: dnd ? "notifications_off" : n > 0 ? "notifications_unread" : "notifications", text: n > 99 ? "99+" : n > 0 ? String(n) : "" };
}

function progress(hints) {
    const v = hints ? hints.value : undefined;
    if (v === undefined || v === null || v === "") return -1;
    const n = Number(v);
    if (!Number.isFinite(n)) return -1;
    return Math.max(0, Math.min(100, Math.round(n)));
}
function running(hints) { const p = progress(hints); return p >= 0 && p < 100; }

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

if (typeof module !== "undefined") module.exports = { autoReasons, keepSkips, withoutSkipped, reasonText, reasonTexts, phoneDevice, buttonActions, actionAt, picture, bigPicture, dndWay, muteButton, bell, dndUntil, dndNext, navIds, topicOf, groupRows, navMove, otpCode, quietNow, quietNextMs, safeBody, decide, autoDnd, ruleFor, cleanRules, addRule, removeRule, minutesLeft, muteRuleFor, toggleMuteFor, swipe, entryId, displayName, iconCandidates, isMuted, toggleMuted, knownApps, groupByApp, toastTimeout, POSITIONS, positionSpec, progress, running };
