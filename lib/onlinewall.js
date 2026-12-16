// 6.71: wallpapers from the web — Bing's picture of the day, Wallhaven (SFW only, no account) and Wikimedia
// Commons' featured pictures. Request URLs, answers → items, and what may be fetched (https, the sources'
// own hosts only: a URL inside an answer never sends curl anywhere else). Nothing runs until the user asks.
// item = { source, id, title, credit, w, h, thumb, full, page }

const SOURCES = ["bing", "wallhaven", "wikimedia"];
const HOSTS = ["www.bing.com", "w.wallhaven.cc", "th.wallhaven.cc", "upload.wikimedia.org", "thumb.wikimedia.org"];
const UA = "hoangducdt-sell (wallpaper browser)";

function allowed(url) {
    const m = /^https:\/\/([a-z0-9.-]+)(?=[/?]|$)/.exec(String(url || ""));
    return !!m && HOSTS.indexOf(m[1]) >= 0;
}
function _https(url) { return /^https:\/\/[^\s@]+$/.test(String(url || "")) ? String(url) : ""; }
function _q(o) { return Object.keys(o).map(k => k + "=" + encodeURIComponent(o[k])).join("&"); }

// o = { query, page (Wallhaven), cont (Wikimedia's continue token) }
function requestUrl(source, o) {
    o = o || {};
    if (source === "bing") return "https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=8&mkt=en-US";
    if (source === "wallhaven") {
        const q = String(o.query || "").trim();
        // purity 100: SFW only; categories general + anime + people
        return "https://wallhaven.cc/api/v1/search?" + _q({ q, categories: "111", purity: "100", sorting: q ? "relevance" : "toplist",
                                                         atleast: "1920x1080", page: Math.max(1, Math.floor(o.page || 1)) });
    }
    if (source === "wikimedia") {
        const p = { action: "query", format: "json", formatversion: "2", generator: "categorymembers",
                    gcmtitle: "Category:Featured pictures on Wikimedia Commons", gcmtype: "file", gcmsort: "timestamp", gcmdir: "desc",
                    gcmlimit: "30", prop: "imageinfo", iiprop: "url|size|mime", iiurlwidth: "480" };
        if (o.cont) p.gcmcontinue = String(o.cont);
        return "https://commons.wikimedia.org/w/api.php?" + _q(p);
    }
    return "";
}

function _json(text) {
    try { const j = JSON.parse(text); return j && typeof j === "object" ? j : null; } catch (e) { return null; }
}
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

// text → { items, next } (next: the page / token for more, or null)
function parse(source, text) {
    const j = _json(text), items = [];
    let next = null;
    if (!j) return { items, next };
    if (source === "bing") {
        for (const im of Array.isArray(j.images) ? j.images : []) {
            const m = im && /^\/th\?id=OHR\.([A-Za-z0-9_-]+)$/.exec(String(im.urlbase || ""));
            if (!m) continue;
            const base = "https://www.bing.com/th?id=OHR." + m[1];
            items.push({ source, id: m[1], title: String(im.title || ""), credit: String(im.copyright || ""), w: 3840, h: 2160,
                         thumb: base + "_400x240.jpg", full: base + "_UHD.jpg", page: _https(im.copyrightlink) });
        }
    } else if (source === "wallhaven") {
        for (const d of Array.isArray(j.data) ? j.data : []) {
            if (!d || d.purity !== "sfw" || !ID_RE.test(String(d.id || ""))) continue;
            const thumb = d.thumbs && (d.thumbs.large || d.thumbs.small);
            if (!allowed(d.path) || !allowed(thumb)) continue;
            items.push({ source, id: String(d.id), title: "", credit: "", w: d.dimension_x | 0, h: d.dimension_y | 0,
                         thumb: String(thumb), full: String(d.path), page: _https(d.url) });
        }
        const m = j.meta || {};
        if (m.current_page > 0 && m.current_page < m.last_page) next = m.current_page + 1;
    } else if (source === "wikimedia") {
        const pages = j.query && Array.isArray(j.query.pages) ? j.query.pages : [];
        for (const p of pages) {
            const ii = p && Array.isArray(p.imageinfo) ? p.imageinfo[0] : null;
            if (!ii || !/^image\/(jpeg|png|webp)$/.test(String(ii.mime || "")) || !(ii.width >= ii.height) || !(ii.width >= 1600)) continue;
            const full = String(ii.url || "").split("?")[0];
            if (!allowed(full) || !allowed(ii.thumburl) || !ID_RE.test(String(p.pageid || ""))) continue;
            items.push({ source, id: String(p.pageid), title: String(p.title || "").replace(/^File:/, "").replace(/\.[A-Za-z0-9]+$/, ""), credit: "",
                         w: ii.width | 0, h: ii.height | 0, thumb: String(ii.thumburl), full, page: _https(ii.descriptionurl) });
        }
        if (j.continue && j.continue.gcmcontinue) next = String(j.continue.gcmcontinue);
    }
    return { items, next };
}

// "<source>-<id>.<ext>": the id cleaned, the extension the file's own (jpg / png / webp), else jpg
function fileName(item) {
    const id = String((item && item.id) || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80);
    if (!id || SOURCES.indexOf(item.source) < 0) return "";
    const m = /\.(jpe?g|png|webp)(?=$|\?)/i.exec(String(item.full || ""));
    return item.source + "-" + id + "." + (m ? m[1].toLowerCase().replace("jpeg", "jpg") : "jpg");
}

// the list: https only (redirects too), 20 s
function fetchArgv(url) {
    return ["curl", "-fsS", "--proto", "=https", "--proto-redir", "=https", "-m", "20", "-A", UA, String(url)];
}
// the picture into <dir>/<name>: https only, ≤ 64 MiB, 5 min; a .part file renamed when whole
function downloadArgv(url, dir, name) {
    return ["sh", "-c", 'mkdir -p "$1" && curl -fsSL --proto =https --proto-redir =https --max-filesize 67108864 -m 300 -A "' + UA + '" -o "$1/$2.part" "$3"'
            + ' && mv -f "$1/$2.part" "$1/$2" || { rm -f "$1/$2.part"; exit 9; }', "sh", String(dir), String(name), String(url)];
}

if (typeof module !== "undefined")
    module.exports = { SOURCES, allowed, requestUrl, parse, fileName, fetchArgv, downloadArgv };
