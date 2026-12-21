const PALETTE = ["#4285f4", "#0b8043", "#e67c73", "#f4511e", "#8e24aa", "#f6bf26", "#039be5", "#616161"];

function normalizeUrl(s) {
    let u = String(s ?? "").trim();
    if (u.length === 0 || u.length > 2048 || /[\s\x00-\x1f\x7f]/.test(u)) return "";
    u = u.replace(/^webcals?:\/\//i, "https://");
    const m = /^(https?):\/\/([^/?#]+)(.*)$/i.exec(u);
    if (!m || m[2].indexOf("@") >= 0 || !/^[A-Za-z0-9.-]+(:\d{1,5})?$|^\[[0-9A-Fa-f:.]+\](:\d{1,5})?$/.test(m[2])) return "";
    return m[1].toLowerCase() + "://" + m[2] + m[3];
}
function host(url) { const m = /^https?:\/\/([^/?#:]+)/.exec(url); return m ? m[1] : url; }
function validColor(c) { return typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c); }

function key(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ("0000000" + h.toString(16)).slice(-8);
}

function sources(list) {
    const out = [], seen = {};
    (Array.isArray(list) ? list : []).forEach(s => {
        const url = normalizeUrl(s && s.url);
        if (!url || seen[url]) return;
        seen[url] = true;
        out.push({ url, key: key(url), color: validColor(s.color) ? s.color : PALETTE[out.length % PALETTE.length],
                   name: typeof s.name === "string" && s.name.trim() ? s.name.trim().slice(0, 60) : host(url) });
    });
    return out;
}
function add(list, url) {
    const l = Array.isArray(list) ? list.filter(s => normalizeUrl(s && s.url)) : [];
    const u = normalizeUrl(url);
    if (!u || l.some(s => normalizeUrl(s.url) === u)) return l;
    return l.concat([{ url: u, color: PALETTE[l.length % PALETTE.length], name: "" }]);
}
function remove(list, url) { return (Array.isArray(list) ? list : []).filter(s => s && normalizeUrl(s.url) !== url); }
function recolor(list, url, color) {
    if (!validColor(color)) return list;
    return (Array.isArray(list) ? list : []).map(s => s && normalizeUrl(s.url) === url ? Object.assign({}, s, { color }) : s);
}

function hours(h) { const n = Math.round(Number(h)); return n >= 1 ? Math.min(24, n) : 1; }
function due(lastAt, now, h) { return lastAt <= 0 || now - lastAt >= hours(h) * 3600000; }

function tag(events, color) { return events.map(e => Object.assign({}, e, { color })); }

function fetchArgv(url, file) {
    const u = normalizeUrl(url), f = String(file ?? "");
    if (!u || f.charAt(0) !== "/" || f.split("/").indexOf("..") >= 0) return null;
    return ["sh", "-c",
        'mkdir -p "${2%/*}" || exit 1\n' +
        'curl -sfL --proto =https,http --proto-redir =https,http --max-time 30 --max-filesize 8000000 -o "$2.tmp" -- "$1" && mv -f "$2.tmp" "$2"\n' +
        'rc=$?; rm -f "$2.tmp"; echo "@rc $rc"; cat -- "$2" 2>/dev/null; exit $rc',
        "sh", u, f];
}

function parseFetch(text) {
    const t = String(text ?? ""), m = /^@rc (\d+)\n?/.exec(t);
    return m ? { ok: m[1] === "0", body: t.slice(m[0].length) } : { ok: false, body: "" };
}

if (typeof module !== "undefined")
    module.exports = { PALETTE, normalizeUrl, key, sources, add, remove, recolor, hours, due, tag, fetchArgv, parseFetch };
