const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const S = require("../scripts/gen-site.js");
const P = require("../lib/palette.js");

const out = fs.mkdtempSync(path.join(os.tmpdir(), "sell-site-"));
test.after(() => fs.rmSync(out, { recursive: true, force: true }));
S.build(out);
const html = {};
for (const l of Object.keys(S.LANGS)) for (const p of S.PAGES) {
    const f = S.LANGS[l].dir + p + ".html";
    html[f] = fs.readFileSync(path.join(out, f), "utf8");
}
const all = (s, re) => [...s.matchAll(re)].map(m => m[1]);

test("every link, picture, style and script inside the site exists, anchors included", () => {
    const bad = [];
    for (const [f, s] of Object.entries(html)) {
        for (const u of all(s.replace(/<link rel="(?:canonical|alternate)"[^>]*>/g, ""), /\s(?:href|src)="([^"]*)"/g)) {
            if (/^https:\/\//.test(u)) continue;
            const [file, anchor] = u.split("#");
            let to = file ? path.posix.join(path.posix.dirname(f), file) : f;
            if (to === "." || to.endsWith("/")) to = path.posix.join(to, "index.html");
            if (to === "..") to = "index.html";
            if (!fs.existsSync(path.join(out, to))) bad.push(f + " → " + u);
            else if (anchor && !html[to].includes(` id="${anchor}"`)) bad.push(f + " → " + u + " (anchor)");
        }
    }
    assert.deepEqual(bad, []);
});

test("nothing is loaded from another site; the policy forbids it too", () => {
    for (const [f, s] of Object.entries(html)) {
        assert.deepEqual(all(s, /<(?:img|script|iframe|link rel="(?:stylesheet|icon)")[^>]*(?:src|href)="(https?:[^"]*)"/g), [], f);
        assert.match(s, /Content-Security-Policy" content="default-src 'none'/, f);
        assert.ok(!/\sstyle="/.test(s), f + ": inline style, blocked by the policy");
        assert.equal(s.split("<script").length - 1, s.split("<script src=").length - 1, f + ": inline script, blocked by the policy");
    }
    assert.ok(!/url\(|@import/.test(fs.readFileSync(path.join(out, "style.css"), "utf8")));
});

test("the languages have the same structure; every picture has a description; tags are closed", () => {
    for (const p of S.PAGES) {
        const tags = l => all(html[S.LANGS[l].dir + p + ".html"].replace(/<(?:code|strong|a)\b[^>]*>/g, ""), /<([a-z][a-z0-9]*)/g).join(" ");
        const of = p === "guide" ? l => all(html[S.LANGS[l].dir + p + ".html"], /<(h[1-4]|table|pre|ol)\b/g).join(" ") : tags;
        assert.equal(of("vi"), of("en"), p);
        assert.equal(of("zh"), of("en"), p);
    }
    for (const [f, s] of Object.entries(html)) {
        assert.ok(all(s, /<img ([^>]*)>/g).every(a => /alt="[^"]+"/.test(a)), f);
        assert.ok(!/undefined|\u0000|\[object/.test(s), f);
        const open = [];
        for (const m of s.matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*?(\/?)>/gi)) {
            if (m[3] || /^(meta|link|img|input|br)$/.test(m[2])) continue;
            if (m[1]) assert.equal(open.pop(), m[2], f); else open.push(m[2]);
        }
        assert.deepEqual(open, [], f);
        const ids = all(s, /\sid="([^"]*)"/g);
        assert.equal(new Set(ids).size, ids.length, f + ": the same id twice");
    }
});

test("text, links and buttons are readable in every palette, light and dark", () => {
    for (const [n, p] of Object.entries(S.PALETTES)) for (const b of [p.light, p.dark]) {
        const v = S.vars(b);
        assert.ok(P.contrast(v.fg, v.bg) >= 7, n + " text");
        assert.ok(P.contrast(v.accent, v.bg) >= 4.5, n + " link");
        assert.ok(P.contrast(v.on, v.accent) >= 4.5, n + " button");
    }
});

test("markdown: what the README uses; HTML in it is text; only web and repo links", () => {
    assert.equal(S.markdown(["a `<b>` **c**", "d"]), "<p>a <code>&lt;b&gt;</code> <strong>c</strong> d</p>");
    assert.equal(S.markdown(["中文，", "下一行"]), "<p>中文，下一行</p>");
    assert.match(S.markdown(["1. x", "   y:", "", "   ```sh", "   a  b", "   ```", "2. z"]), /^<ol>\n<li>x y:\n<pre[^>]*><code>a {2}b<\/code><\/pre><\/li>\n<li>z<\/li>\n<\/ol>$/);
    assert.match(S.markdown(["| a | b |", "| --- | --- |", "| `x \\| y` | <i> |"]), /<td><code>x \| y<\/code><\/td><td>&lt;i&gt;<\/td>/);
    assert.match(S.markdown(["[s](docs/a.md)"]), /href="https:\/\/github\.com\/hoangducdt\/hoangducdt-sell\/blob\/main\/docs\/a\.md"/);
    assert.throws(() => S.markdown(["[s](javascript:alert)"]));
    assert.equal(S.slug("Uninstall / restore"), "uninstall--restore");
});

for (const [lang, keyring, test_, dev] of [["vi", /vòng khoá/, /Bản thử/i, /đang được phát triển/],
    ["en", /keyring/i, /test version/i, /under development|in development/i],
    ["zh", /密钥环/, /测试版/, /正在开发/]]) {
    test(`site ${lang}: the privacy page says where the login and the data really are`, () => {
        const p = fs.readFileSync(path.join(__dirname, `../site/privacy.${lang}.html`), "utf8");
        assert.match(p, keyring);
        assert.doesNotMatch(p, test_);
        const d = fs.readFileSync(path.join(__dirname, `../site/drive.${lang}.html`), "utf8");
        assert.doesNotMatch(d, dev);
    });
}

test("the home pages do not call Google Drive unfinished", () => {
    for (const l of Object.keys(S.LANGS)) assert.doesNotMatch(html[S.LANGS[l].dir + "index.html"], /đang phát triển|in development|正在开发/i);
});

for (const [lang, purpose, ncii] of [["vi", /Mục đích/, /ảnh nhạy cảm.*do AI tạo/s],
    ["en", /Purpose/, /AI-generated non-consensual intimate imagery/],
    ["zh", /用途/, /AI 生成的未经同意的私密影像/]]) {
    test(`site ${lang}: the Drive home page states its purpose and what Google data is never used for`, () => {
        const d = fs.readFileSync(path.join(__dirname, `../site/drive.${lang}.html`), "utf8");
        assert.match(d, purpose);
        assert.match(d, ncii);
        assert.ok(d.includes('href="https://developers.google.com/terms/api-services-user-data-policy"'), "User Data Policy link");
    });
}

test("Search Console's verification files are published at the site's root, unchanged", () => {
    const files = fs.readdirSync(path.join(__dirname, "..", "site")).filter(f => /^google[0-9a-f]+\.html$/.test(f));
    assert.ok(files.length > 0, "site/google<id>.html");
    for (const f of files) {
        const src = fs.readFileSync(path.join(__dirname, "..", "site", f), "utf8");
        assert.match(src, /^google-site-verification: google[0-9a-f]+\.html\s*$/);
        assert.equal(fs.readFileSync(path.join(out, f), "utf8"), src, f);
    }
});

test("every page's head carries Search Console's verification tag", () => {
    for (const [f, s] of Object.entries(html))
        assert.match(s.split("</head>")[0], /<meta name="google-site-verification" content="[\w-]{43}" \/>/, f);
});
