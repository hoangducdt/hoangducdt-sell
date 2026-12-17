const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../lib/rss.js");

// 6.73.3: the RSS widget
const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>Tin &amp; Bài</title><link>https://ex.com</link>
<item><title><![CDATA[Một <b>tin</b> mới]]></title><link>https://ex.com/a?x=1&amp;y=2</link><pubDate>Wed, 16 Dec 2026 08:00:00 GMT</pubDate></item>
<item><title>Hai &#8220;quote&#8221; &#x2014; dash</title><link> https://ex.com/b </link></item>
<item><title>Bad link</title><link>javascript:alert(1)</link></item>
</channel></rss>`;
const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><title type="text">Atom feed</title>
<entry><title>E1</title><link rel="self" href="https://ex.com/self"/><link rel="alternate" href="https://ex.com/e1"/><updated>2026-12-15T10:00:00Z</updated></entry>
<entry><title type="html">E2 &lt;i&gt;x&lt;/i&gt;</title><link href="https://ex.com/e2"/><published>2026-12-14T10:00:00Z</published></entry></feed>`;

test("parse: RSS 2.0 — title, links, dates, CDATA, entities, unsafe links dropped", () => {
    const f = R.parse(RSS);
    assert.equal(f.title, "Tin & Bài");
    assert.equal(f.items.length, 3);
    assert.deepEqual(f.items[0], { title: "Một tin mới", link: "https://ex.com/a?x=1&y=2", date: Date.parse("Wed, 16 Dec 2026 08:00:00 GMT") });
    assert.equal(f.items[1].title, "Hai “quote” — dash");
    assert.equal(f.items[1].link, "https://ex.com/b");
    assert.equal(f.items[1].date, 0);
    assert.equal(f.items[2].link, "");          // not http(s): not opened
});

test("parse: Atom — the alternate link, updated / published", () => {
    const f = R.parse(ATOM);
    assert.equal(f.title, "Atom feed");
    assert.deepEqual(f.items.map(i => i.link), ["https://ex.com/e1", "https://ex.com/e2"]);
    assert.equal(f.items[1].title, "E2 x");
    assert.equal(f.items[0].date, Date.parse("2026-12-15T10:00:00Z"));
});

test("parse: not a feed → null; caps the item count", () => {
    assert.equal(R.parse("<html><body>hi</body></html>"), null);
    assert.equal(R.parse(""), null);
    const many = "<rss><channel><title>t</title>" + "<item><title>x</title></item>".repeat(200) + "</channel></rss>";
    assert.equal(R.parse(many).items.length, R.MAX_ITEMS);
});

test("validUrl / feedArgv: http(s) only, size and time capped", () => {
    assert.equal(R.validUrl("https://ex.com/feed"), true);
    assert.equal(R.validUrl("http://ex.com/rss.xml"), true);
    for (const u of ["file:///etc/passwd", "ftp://x", "", "https://", "-o/tmp/x", "https://a b"]) assert.equal(R.validUrl(u), false, u);
    const a = R.feedArgv("https://ex.com/feed");
    assert.equal(a[0], "curl");
    assert.equal(a[a.length - 1], "https://ex.com/feed");
    assert.ok(a.includes("--max-filesize") && a.includes("-m"));
    assert.equal(a[a.indexOf("--proto") + 1], "=http,https");
    assert.equal(R.feedArgv("file:///etc/passwd"), null);
});

test("ago: minutes / hours / days", () => {
    const now = Date.parse("2026-12-16T12:00:00Z"), tr = s => s;
    assert.equal(R.ago(now - 30e3, now, tr), "vừa xong");
    assert.equal(R.ago(now - 5 * 60e3, now, tr), "5 phút");
    assert.equal(R.ago(now - 3 * 3600e3, now, tr), "3 giờ");
    assert.equal(R.ago(now - 2 * 86400e3, now, tr), "2 ngày");
    assert.equal(R.ago(0, now, tr), "");
});

test("rss widget type: interactive (a click opens an item), no feed until one is set", () => {
    const W = require("../lib/widgets.js");
    assert.equal(W.TYPES.rss.interactive, true);
    assert.equal(W.TYPES.rss.options.url, "");
});

test("titles: no tag start left behind (CodeQL js/incomplete-multi-character-sanitization), a lone < kept", () => {
    const t = x => R.parse("<rss><channel><item><title>" + x + "</title></item></channel></rss>").items[0].title;
    for (const x of ["x &lt;script", "&lt;scr&lt;script&gt;ipt&gt;y", "&lt;&lt;b&gt;script&gt;alert(1)", "a &lt;!-- c"]) assert.doesNotMatch(t(x), /<[a-z!/?]/i, x);
    assert.equal(t("a &lt; b"), "a < b");
    assert.equal(t("1 &lt;2"), "1 <2");
});
