// 6.114: the network while gaming (Game HUD block "net", services/GameHud.qml): `ping -O` once a second
// to Cloudflare, Google or the router; the last WINDOW answers → average ping, jitter (mean change
// between replies), loss. Runs only while the HUD shows the block. Pure — QML and node.

const WINDOW = 30;
const TARGETS = { cloudflare: "1.1.1.1", google: "8.8.8.8" };

// "64 bytes from …: icmp_seq=3 ttl=53 time=44.3 ms" → { seq, ms }; "no answer yet for icmp_seq=4" and
// "From … icmp_seq=5 Destination Host Unreachable" → { seq, lost }
function parseLine(line) {
    const s = String(line || "");
    const seq = /icmp_seq=(\d+)/.exec(s);
    if (!seq) return null;
    const t = /time[=<]([0-9.]+) ?ms/.exec(s);
    if (t) return { seq: +seq[1], ms: +t[1] };
    if (/no answer|Unreachable|timed out|Time to live exceeded/i.test(s)) return { seq: +seq[1], lost: true };
    return null;
}
// the window with one answer added (a late reply replaces its "no answer"); the last WINDOW kept
function add(win, r) {
    const w = (win || []).filter(x => x.seq !== r.seq).concat([r]).sort((a, b) => a.seq - b.seq);
    return w.length > WINDOW ? w.slice(w.length - WINDOW) : w;
}
function _1(v) { return Math.round(v * 10) / 10; }
function stats(win) {
    const w = win || [];
    if (!w.length) return { ping: -1, jitter: -1, loss: -1, last: -1 };
    const ok = w.filter(x => !x.lost).map(x => x.ms);
    const loss = Math.round(100 * (w.length - ok.length) / w.length);
    if (!ok.length) return { ping: -1, jitter: -1, loss, last: -1 };
    let j = 0;
    for (let i = 1; i < ok.length; i++) j += Math.abs(ok[i] - ok[i - 1]);
    return { ping: _1(ok.reduce((a, b) => a + b, 0) / ok.length), jitter: ok.length > 1 ? _1(j / (ok.length - 1)) : 0,
             loss, last: ok[ok.length - 1] };
}
// good: < 60 ms, jitter < 20, no loss · bad: ≥ 150 ms or loss ≥ 5 % · else fair
function level(s) {
    if (!s || s.ping < 0) return s && s.loss >= 100 ? "bad" : "";
    if (s.ping >= 150 || s.loss >= 5) return "bad";
    if (s.ping >= 60 || s.jitter >= 20 || s.loss > 0) return "fair";
    return "good";
}

// `ip route show default` → the gateway ("" when none)
function gateway(text) {
    const m = /^default via ([0-9A-Fa-f:.]+)/m.exec(String(text || ""));
    return m ? m[1] : "";
}
function hostFor(target, gw) { return target === "router" ? (gw || "") : (TARGETS[target] || TARGETS.cloudflare); }
function argv(host) {
    if (!/^[0-9A-Fa-f:.]+$/.test(String(host || ""))) return null;
    return ["ping", "-n", "-O", "-i", "1", "-W", "1", "--", host];
}

if (typeof module !== "undefined") module.exports = { WINDOW, TARGETS, parseLine, add, stats, level, gateway, hostFor, argv };
