// 6.73.3: the RSS widget — RSS 2.0 / Atom feeds read with a few regular expressions (no XML parser
// in QML's JS). Plain functions (no .pragma): also loaded by node for the tests.

var MAX_ITEMS = 30;
var UA = "hoangducdt-sell (feed widget)";

// http(s) with a host, no spaces: the only addresses fetched, and the only links opened
function validUrl(u) {
    return typeof u === "string" && /^https?:\/\/[^\s/?#]+[^\s]*$/i.test(u);
}

// curl the feed: http(s) only (also after redirects), ≤ 5 MiB, 20 s
function feedArgv(url) {
    if (!validUrl(url)) return null;
    return ["curl", "-fsSL", "--proto", "=http,https", "--proto-redir", "=http,https", "--max-filesize", "5242880",
            "-m", "20", "-A", UA, String(url)];
}

function _decode(s) {
    return String(s)
        .replace(/&#x([0-9a-f]+);/gi, function (m, h) { return String.fromCodePoint(parseInt(h, 16)); })
        .replace(/&#(\d+);/g, function (m, d) { return String.fromCodePoint(parseInt(d, 10)); })
        .replace(/&quot;/g, "\"").replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
}
// element text: CDATA kept as is, otherwise entities decoded; tags (also escaped ones) removed
function _text(raw) {
    if (raw == null) return "";
    var s = String(raw).trim();
    var cdata = s.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
    s = cdata ? cdata[1] : _decode(s);
    // tags off until none is left (one pass can join the halves of a split tag), then any tag start
    // still open ("<script" with no ">"); a lone "<" (a < b) stays
    for (var prev = ""; prev !== s;) { prev = s; s = s.replace(/<[^>]*>/g, ""); }
    return s.replace(/<(?=[a-z!/?])/gi, "").replace(/\s+/g, " ").trim();
}
function _tag(block, name) {
    var m = block.match(new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name + ">", "i"));
    return m ? m[1] : null;
}
function _date(s) {
    var t = Date.parse(_text(s));
    return isFinite(t) ? t : 0;
}
function _link(s) {
    var u = _decode(String(s || "").trim());
    return validUrl(u) ? u : "";
}
// Atom: <link rel="alternate" href> (or one without rel)
function _atomLink(block) {
    var links = block.match(/<link\b[^>]*>/gi) || [];
    var best = "";
    for (var i = 0; i < links.length; i++) {
        var rel = (links[i].match(/\brel\s*=\s*["']([^"']*)["']/i) || [])[1] || "alternate";
        var href = (links[i].match(/\bhref\s*=\s*["']([^"']*)["']/i) || [])[1];
        if (rel === "alternate" && href) { best = href; break; }
    }
    return _link(best);
}

// → { title, items: [{ title, link, date }] } (date: ms, 0 = unknown; link "" = none / unsafe), null = not a feed
function parse(xml) {
    var s = String(xml || "");
    var atom = /<feed[\s>]/i.test(s), rss = /<(rss|rdf:RDF|channel)[\s>]/i.test(s);
    if (!atom && !rss) return null;
    var out = [];
    var re = atom ? /<entry[\s>][\s\S]*?<\/entry>/gi : /<item[\s>][\s\S]*?<\/item>/gi;
    var blocks = s.match(re) || [];
    var head = s.split(atom ? /<entry[\s>]/i : /<item[\s>]/i)[0];
    for (var i = 0; i < blocks.length && out.length < MAX_ITEMS; i++) {
        var b = blocks[i];
        out.push({
            title: _text(_tag(b, "title")),
            link: atom ? _atomLink(b) : _link(_text(_tag(b, "link"))),
            date: _date(atom ? (_tag(b, "updated") || _tag(b, "published") || "") : (_tag(b, "pubDate") || _tag(b, "dc:date") || ""))
        });
    }
    return { title: _text(_tag(head, "title")), items: out };
}

// "5 phút" · "3 giờ" · "2 ngày" since `t` (Vietnamese through `tr`); "" when unknown
function ago(t, now, tr) {
    if (!t) return "";
    var f = tr || function (x) { return x; };
    var m = Math.floor(Math.max(0, now - t) / 60000);
    if (m < 1) return f("vừa xong");
    if (m < 60) return m + " " + f("phút");
    if (m < 1440) return Math.floor(m / 60) + " " + f("giờ");
    return Math.floor(m / 1440) + " " + f("ngày");
}

if (typeof module !== "undefined") module.exports = { MAX_ITEMS, validUrl, feedArgv, parse, ago };
