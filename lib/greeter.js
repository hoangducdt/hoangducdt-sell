const START = { phase: "idle", answer: null, prompt: "", hidden: true, note: "", noteIsError: false };
const SAFE = "sell-safe";
const LINE_MAX = 1000;

function _st(o) { return Object.assign({}, START, o); }

function sendable(text) {
    const t = String(text === undefined || text === null ? "" : text);
    return !/[\u0000-\u001f\u007f]/.test(t) && unescape(encodeURIComponent(t)).length <= LINE_MAX;
}

function submit(st, user, session, text) {
    if (!sendable(text) || !sendable(user) || !sendable(session) || !user || !session) return { st, open: false, send: [] };
    if (st.phase === "prompt") return { st: _st({ phase: "waiting", answer: st.answer }), open: false, send: [text] };
    if (st.phase !== "idle") return { st, open: false, send: [] };
    return { st: _st({ phase: "waiting", answer: text }), open: true, send: [user, session] };
}

function line(st, text) {
    const s = String(text || ""), cut = s.indexOf(" ");
    const kind = cut < 0 ? s : s.slice(0, cut), rest = cut < 0 ? "" : s.slice(cut + 1).trim();
    const none = { st, send: [], end: "" };
    if (st.phase === "idle") return none;
    switch (kind) {
    case "secret":
    case "ask":
        if (kind === "secret" && st.answer !== null) return { st: Object.assign({}, st, { answer: null }), send: [st.answer], end: "" };
        return { st: Object.assign({}, st, { phase: "prompt", prompt: rest, hidden: kind === "secret" }), send: [], end: "" };
    case "info":
    case "error":
        return { st: Object.assign({}, st, { note: rest, noteIsError: kind === "error" }), send: [], end: "" };
    case "done": return { st: START, send: [], end: "done" };
    case "failed": return { st: START, send: [], end: "failed", reason: rest, note: st.note };
    }
    return none;
}

function closed(st) { return st.phase === "idle" ? { st, end: "" } : { st: START, end: "lost" }; }

const REASONS = {
    "Authentication failure": "wrong",
    "User not known to the underlying authentication module": "wrong",
    "unknown user": "wrong",
    "bad user name": "wrong",
    "Have exhausted maximum number of retries for service": "locked",
    "User account has expired": "expired",
    "this session is not installed": "session",
    "this account cannot sign in here": "account",
    "no session to go back to": "back",
    "could not go back to the session": "back"
};
function reason(text) { return REASONS[text] || "other"; }

function pickUser(state, current) {
    const s = state || {}, users = s.users || [];
    const has = n => !!n && users.some(u => u.name === n);
    if (has(s.prefer)) return s.prefer;
    if (has(current)) return current;
    const last = s.last && s.last.user;
    return has(last) ? last : users.length ? users[0].name : "";
}

function pickSession(state, user) {
    const s = state || {}, list = s.sessions || [];
    const has = id => !!id && list.some(x => x.id === id);
    const last = s.last && s.last.sessions && s.last.sessions[user];
    if (has(last)) return last;
    if (has("niri")) return "niri";
    const usual = list.filter(x => x.id !== SAFE)[0] || list[0];
    return usual ? usual.id : "";
}

function step(list, current, by) {
    const n = (list || []).length;
    if (!n) return current;
    const i = list.indexOf(current);
    return list[((i < 0 ? 0 : i + by) % n + n) % n];
}

function parseState(text) {
    let o = null;
    try { o = JSON.parse(text); } catch (e) { return null; }
    if (!o || o.type !== "state") return null;
    const users = (Array.isArray(o.users) ? o.users : []).filter(u => u && typeof u.name === "string" && u.name)
        .map(u => ({ name: u.name, full: String(u.full || u.name), icon: typeof u.icon === "string" ? u.icon : "", signedIn: u.signedIn === true }));
    const sessions = (Array.isArray(o.sessions) ? o.sessions : []).filter(x => x && typeof x.id === "string" && x.id)
        .map(x => ({ id: x.id, name: String(x.name || x.id) }));
    return { mode: o.mode === "basic" ? "basic" : "full", host: String(o.host || ""), users, sessions, last: o.last || {}, prefer: String(o.prefer || ""),
             ended: String(o.ended || ""), reason: String(o.reason || ""), canLeave: o.canLeave === true };
}

function layoutFor(l, types) {
    const src = l && l.widgets && l.widgets.length !== undefined ? Array.from(l.widgets) : [];
    return { widgets: src.filter(w => w && types.indexOf(w.type) >= 0) };
}

if (typeof module !== "undefined") module.exports = { START, SAFE, sendable, submit, line, closed, reason, pickUser, pickSession, step, parseState, layoutFor };
