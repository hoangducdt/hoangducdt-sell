const MAX_REST = 512;
const NOT_AGENT = "(?:(?!\\[agent\\])[^\\n])*?";
const BOL = "(?:^|\\n)";

const PATTERNS = [
    { kind: "confirm", re: new RegExp(BOL + "\\[agent\\]" + NOT_AGENT + "Confirm passkey (\\d{6})" + NOT_AGENT + ": ") },
    { kind: "pin", re: new RegExp(BOL + "\\[agent\\]" + NOT_AGENT + "Enter PIN code: ") },
    { kind: "passkey", re: new RegExp(BOL + "\\[agent\\]" + NOT_AGENT + "Enter passkey" + NOT_AGENT + ": ") },
    { kind: "authorize", re: new RegExp(BOL + "\\[agent\\]" + NOT_AGENT + "Accept pairing" + NOT_AGENT + ": ") },
    { kind: "service", re: new RegExp(BOL + "\\[agent\\]" + NOT_AGENT + "Authorize service (\\S+)" + NOT_AGENT + ": ") },
    { kind: "display", re: /(?:^|\n)\[agent\] (?:Passkey|PIN code): (\S+)\n/ },
    { kind: "cancel", re: /(?:^|\n)Request canceled\n/ }
];


function strip(s) {
    return String(s)
        .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "")
        .replace(/\x1b[()][A-Za-z0-9]/g, "")
        .replace(/\r/g, "\n")
        .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "");
}

function makeEvent(kind, m) {
    if (kind === "confirm") return { kind, passkey: m[1] };
    if (kind === "service") return { kind, service: m[1] };
    if (kind === "display") return { kind, code: m[1] };
    return { kind };
}

function feed(rest, chunk) {
    const buf = (rest || "") + strip(chunk);
    const events = [];
    let pos = 0;
    for (;;) {
        let best = null;
        for (const p of PATTERNS) {
            p.re.lastIndex = 0;
            const m = p.re.exec(buf.slice(pos));
            if (m && (!best || m.index < best.m.index)) best = { kind: p.kind, m };
        }
        if (!best) break;
        events.push(makeEvent(best.kind, best.m));
        pos += best.m.index + best.m[0].length;
    }
    let tail = buf.slice(pos);
    if (tail.length > MAX_REST) tail = "\x00" + tail.slice(-(MAX_REST - 1));
    return { events, rest: tail };
}

function answer(ev, value) {
    if (!ev) return null;
    switch (ev.kind) {
    case "confirm":
    case "authorize":
    case "service":
        return value === true ? "yes\n" : "no\n";
    case "passkey": {
        const s = String(value);
        return /^\d{1,6}$/.test(s) ? s + "\n" : null;
    }
    case "pin": {
        const s = String(value);
        return /^[\x20-\x7e]{1,16}$/.test(s) ? s + "\n" : null;
    }
    default:
        return null;
    }
}

function same(a, b) {
    return !!a && !!b && a.kind === b.kind && a.passkey === b.passkey && a.service === b.service && a.code === b.code;
}

function merge(pending, ev) {
    if (ev.kind === "cancel") return { pending: null, reject: false, changed: !!pending };
    if (!pending) return { pending: ev, reject: false, changed: true };
    if (same(pending, ev)) return { pending, reject: false, changed: false };
    return { pending: null, reject: true, changed: true };
}

function suspiciousName(name) {
    const s = String(name || "");
    return /[\x00-\x1f\x7f]/.test(s) || /\[agent\]/i.test(s) || /request cancel/i.test(s);
}

function rejectReply(ev) {
    if (!ev) return "";
    if (ev.kind === "pin" || ev.kind === "passkey") return "\n";
    if (ev.kind === "confirm" || ev.kind === "authorize" || ev.kind === "service") return "no\n";
    return "";
}

if (typeof module !== "undefined") module.exports = { strip, feed, answer, merge, suspiciousName, rejectReply };
