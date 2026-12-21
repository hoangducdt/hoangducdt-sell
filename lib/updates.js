const HELPERS = ["paru", "yay"];

const CHECK = 'h=""; for c in paru yay; do command -v "$c" >/dev/null 2>&1 && { h=$c; break; }; done; '
    + 'echo "@helper $h"; echo "@repo"; checkupdates 2>/dev/null; echo "@code $?"; '
    + 'if [ -n "$h" ]; then echo "@aur"; "$h" -Qua 2>/dev/null; echo "@aurcode $?"; fi; '
    + 'grep -qx "AUR_REVIEW=yes" "${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt-dot/options.env" 2>/dev/null && echo "@review"; true';

const NEWS_URL = "https://archlinux.org/feeds/news/";
const NEWS = '; echo "@lastupgrade"; grep -a "starting full system upgrade" /var/log/pacman.log 2>/dev/null | tail -n 1; '
    + 'echo "@news"; curl -sfL --max-time 10 --max-filesize 2000000 "' + NEWS_URL + '" 2>/dev/null; echo; echo "@newsend"; true';

const PKG = /^([A-Za-z0-9@._+-]+) (\S+) -> (\S+)/;

function parse(text, now) {
    const r = { ok: false, helper: "", repo: [], aur: [], count: 0, review: false, news: [] };
    let part = "", code = null, newsXml = null, lastUpgrade = null;
    for (const line of String(text || "").split("\n")) {
        if (line === "@newsend") { part = ""; continue; }
        if (part === "news") { newsXml += line + "\n"; continue; }
        if (part === "lastupgrade") { part = ""; if (!line.startsWith("@")) { lastUpgrade = pacmanTime(line); continue; } }
        if (line === "@news") { part = "news"; newsXml = ""; continue; }
        if (line === "@lastupgrade") { part = "lastupgrade"; continue; }
        if (line.startsWith("@helper")) { const h = line.slice(7).trim(); r.helper = HELPERS.indexOf(h) >= 0 ? h : ""; continue; }
        if (line === "@repo") { part = "repo"; continue; }
        if (line === "@aur") { part = "aur"; continue; }
        if (line === "@review") { r.review = true; part = ""; continue; }
        if (line.startsWith("@code ")) { code = parseInt(line.slice(6), 10); part = ""; continue; }
        if (line.startsWith("@aurcode ")) { const c = parseInt(line.slice(9), 10); if (c !== 0) r.aur = []; part = ""; continue; }
        const m = PKG.exec(line);
        if (m && part) r[part].push({ name: m[1], from: m[2], to: m[3] });
    }
    r.ok = code === 0 || code === 2;
    if (!r.ok) { r.repo = []; r.aur = []; }
    r.count = r.repo.length + r.aur.length;
    if (newsXml !== null) r.news = newsSince(parseNews(newsXml), lastUpgrade, now || Date.now());
    return r;
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
function _zone(z) {
    if (!z || /^(gmt|ut|utc|z)$/i.test(z)) return 0;
    const m = /^([+-])(\d\d):?(\d\d)$/.exec(z);
    return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
}
function rfc822(s) {
    const m = /(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})\s+(\d\d):(\d\d)(?::(\d\d))?\s*([A-Za-z]+|[+-]\d\d:?\d\d)?/.exec(String(s || ""));
    if (!m || MONTHS[m[2].toLowerCase()] === undefined) return NaN;
    return Date.UTC(+m[3], MONTHS[m[2].toLowerCase()], +m[1], +m[4], +m[5], +(m[6] || 0)) - _zone(m[7]) * 60000;
}
function pacmanTime(line) {
    const m = /^\[(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d))?([+-]\d\d:?\d\d|Z)?\]/.exec(String(line || ""));
    if (!m) return null;
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) - _zone(m[7]) * 60000;
}
function _plainText(s) {
    let out = "", inTag = false;
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (inTag) { if (c === ">") inTag = false; continue; }
        if (c === "<") { if (/[A-Za-z/!?]/.test(s[i + 1] || "")) inTag = true; else out += "‹"; continue; }
        out += c === ">" ? "›" : c;
    }
    return out;
}
function _text(s) {
    return _plainText(String(s || "").replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1")
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&")).trim();
}
function _elements(s, tag, max) {
    const out = [], open = "<" + tag, close = "</" + tag + ">";
    let i = 0;
    while (out.length < max && (i = s.indexOf(open, i)) >= 0) {
        const c = s.charAt(i + open.length);
        if (!/^[\s>/]$/.test(c)) { i += open.length; continue; }
        const gt = s.indexOf(">", i);
        if (gt < 0) break;
        const end = s.indexOf(close, gt);
        if (end < 0) break;
        out.push(s.slice(gt + 1, end));
        i = end + close.length;
    }
    return out;
}
function parseNews(xml) {
    const out = [];
    const items = _elements(String(xml || ""), "item", 200);
    for (const it of items) {
        const get = tag => { const m = _elements(it, tag, 1); return m.length ? _text(m[0].slice(0, 4000)) : ""; };
        const title = get("title"), link = get("link"), time = rfc822(get("pubDate"));
        if (!title || !Number.isFinite(time)) continue;
        out.push({ title: title.slice(0, 200), link: /^https:\/\/archlinux\.org\//.test(link) ? link : "", time });
    }
    return out;
}
const NEWS_DAYS = 14;
function newsSince(items, since, now) {
    const from = since !== null && since !== undefined && Number.isFinite(since) ? since : now - NEWS_DAYS * 86400e3;
    return (items || []).filter(i => i.time > from && i.time <= now + 86400e3).sort((a, b) => b.time - a.time).slice(0, 5);
}

function upgradeArgv(helper, review) {
    if (HELPERS.indexOf(helper) < 0) return ["sudo", "pacman", "-Syu"];
    return helper === "paru" && review ? ["paru", "-Syu", "--review"] : [helper, "-Syu"];
}

function shellUpgradeSteps(helper, review, hasAur, aurInShell) {
    const steps = [{ what: "repo", argv: ["pkexec", "pacman", "-Syu", "--noconfirm"] }];
    const aur = hasAur === true && HELPERS.indexOf(helper) >= 0;
    const here = aur && aurInShell === true && review !== true;
    if (here) {
        const common = ["-Sua", "--noconfirm", "--batchinstall", "--sudo", "pkexec"];
        steps.push({ what: "aur", argv: helper === "paru"
            ? ["paru", ...common, "--skipreview"]
            : ["yay", ...common, "--answerdiff", "None", "--answerclean", "None", "--answeredit", "None"] });
    }
    return { steps, aurInTerminal: aur && !here };
}
function stepOutcome(code) {
    if (code === 0) return "ok";
    if (code === 126) return "cancelled";
    if (code === 127) return "denied";
    return "error";
}

const LOCK_WAIT = 'n=0; while [ -e /var/lib/pacman/db.lck ] && [ "$n" -lt 600 ]; do [ "$n" = 0 ] && printf "%s\\n" "$1"; sleep 1; n=$((n + 1)); done; shift; exec "$@"';
function waitLock(argv, text) { return ["sh", "-c", LOCK_WAIT, "sh", String(text || ""), ...argv]; }

const FORCED_AGE = 30 * 60e3;
function due(last, now, interval, forced) {
    if (!last) return true;
    return now - last >= (forced ? FORCED_AGE : interval);
}

if (typeof module !== "undefined") module.exports = { CHECK, NEWS, NEWS_URL, parse, parseNews, rfc822, pacmanTime, newsSince, upgradeArgv, shellUpgradeSteps, stepOutcome, waitLock, due, HELPERS };
