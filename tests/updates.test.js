const test = require("node:test");
const assert = require("node:assert/strict");
const U = require("../lib/updates.js");

const OUT = `@helper paru
@repo
linux 6.18.1-1 -> 6.18.2-1
mesa 1:25.3.0-1 -> 1:25.3.1-1
@code 0
@aur
quickshell 0.3.2-1 -> 0.3.3-1
@aurcode 0
`;

test("parse: repo and AUR lines, helper, counts", () => {
    const r = U.parse(OUT);
    assert.equal(r.ok, true);
    assert.equal(r.helper, "paru");
    assert.deepEqual(r.repo.map(p => p.name), ["linux", "mesa"]);
    assert.deepEqual(r.repo[1], { name: "mesa", from: "1:25.3.0-1", to: "1:25.3.1-1" });
    assert.deepEqual(r.aur.map(p => p.name), ["quickshell"]);
    assert.equal(r.count, 3);
});

test("parse: checkupdates exit 2 = nothing to update (not an error); no AUR helper", () => {
    const r = U.parse("@helper \n@repo\n@code 2\n");
    assert.equal(r.ok, true);
    assert.equal(r.count, 0);
    assert.equal(r.helper, "");
});

test("parse: checkupdates exit 1 (no network, db lock) is an error; a failing AUR query only drops the AUR part", () => {
    assert.equal(U.parse("@helper \n@repo\n@code 1\n").ok, false);
    const r = U.parse("@helper yay\n@repo\nfoo 1-1 -> 2-1\n@code 0\n@aur\n@aurcode 1\n");
    assert.equal(r.ok, true);
    assert.equal(r.count, 1);
    assert.deepEqual(r.aur, []);
});

test("parse: junk lines (warnings) are not packages", () => {
    const r = U.parse("@helper \n@repo\n==> WARNING: something\nfoo 1-1 -> 2-1\n@code 0\n");
    assert.deepEqual(r.repo.map(p => p.name), ["foo"]);
});

test("upgradeArgv: the AUR helper when there is one, else sudo pacman; no shell text", () => {
    assert.deepEqual(U.upgradeArgv("paru"), ["paru", "-Syu"]);
    assert.deepEqual(U.upgradeArgv("yay"), ["yay", "-Syu"]);
    assert.deepEqual(U.upgradeArgv(""), ["sudo", "pacman", "-Syu"]);
    assert.deepEqual(U.upgradeArgv("rm -rf /"), ["sudo", "pacman", "-Syu"]);
});

test("due: first check after the start delay, then every interval; a forced check (panel opened) after 30 min", () => {
    const H = 3600e3;
    assert.equal(U.due(0, 10 * H, 6 * H, false), true);       // never checked
    assert.equal(U.due(10 * H, 11 * H, 6 * H, false), false);
    assert.equal(U.due(10 * H, 16 * H, 6 * H, false), true);
    assert.equal(U.due(10 * H, 10 * H + 20 * 60e3, 6 * H, true), false);
    assert.equal(U.due(10 * H, 10 * H + 31 * 60e3, 6 * H, true), true);
});

// audit 4 R1#M1: updates.intervalHours ≥ 597 put the Timer's interval past INT_MAX — Qt then fired it
// every millisecond (10 221 warnings a minute); junk values must not either (lib/period.js, used by
// Updates, Weather and the wallpaper rotation)
test("periodMs: a config period → a Timer interval Qt accepts, junk → the default", () => {
    const { periodMs } = require("../lib/period.js");
    const H = 3600e3;
    assert.equal(periodMs(6, H, 6, 1, 168), 6 * H);
    assert.equal(periodMs(0.2, H, 6, 1, 168), H);
    assert.equal(periodMs(10000, H, 6, 1, 168), 168 * H);
    for (const v of [undefined, null, "x", NaN]) assert.equal(periodMs(v, H, 6, 1, 168), 6 * H, String(v));
    assert.ok(periodMs(1e12, 60000, 30, 1, 10080) < 2 ** 31);
    const fs = require("node:fs"), path = require("node:path");
    for (const f of ["services/Updates.qml", "services/Weather.qml", "services/Wallpaper.qml"])
        assert.match(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), /P\.periodMs\(/, f);
});

// audit 5 R2#10: the Update button ran `paru -Syu` — with the installer's AUR_REVIEW=yes (review every
// PKGBUILD before it is built) a SkipReview in paru.conf would build AUR updates unread
test("AUR_REVIEW=yes in the installer's options: the upgrade forces paru's PKGBUILD review (audit 5 R2#10)", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    assert.equal(U.parse(OUT).review, false);
    assert.equal(U.parse(OUT + "@review\n").review, true);
    assert.deepEqual(U.upgradeArgv("paru", true), ["paru", "-Syu", "--review"]);
    assert.deepEqual(U.upgradeArgv("paru", false), ["paru", "-Syu"]);
    assert.deepEqual(U.upgradeArgv("", true), ["sudo", "pacman", "-Syu"]);
    // CHECK prints @review from the options file the installer writes
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "upd-"));
    try {
        fs.mkdirSync(path.join(d, "hoangducdt-dot"));
        const run = () => spawnSync("sh", ["-c", U.CHECK], { encoding: "utf8", env: { PATH: "/usr/bin:/bin", XDG_STATE_HOME: d } }).stdout;
        fs.writeFileSync(path.join(d, "hoangducdt-dot/options.env"), "LTS_KERNEL=no\nAUR_REVIEW=no\n");
        assert.doesNotMatch(run(), /@review/);
        fs.writeFileSync(path.join(d, "hoangducdt-dot/options.env"), "LTS_KERNEL=no\nAUR_REVIEW=yes\n");
        assert.match(run(), /^@review$/m);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

// 5.81: Arch news since the last full upgrade
const FEED = '<?xml version="1.0" encoding="utf-8"?>\n<rss version="2.0"><channel><title>Arch Linux: Recent news updates</title>'
    + '<item><title>Manual intervention for foo &amp; bar</title><link>https://archlinux.org/news/foo/</link><description>&lt;p&gt;x&lt;/p&gt;</description><pubDate>Wed, 10 Dec 2026 12:00:00 +0000</pubDate></item>'
    + '<item><title>Old news</title><link>https://archlinux.org/news/old/</link><pubDate>Mon, 01 Dec 2026 08:00:00 +0000</pubDate></item>'
    + '<item><title>Phishing</title><link>https://evil.example/x</link><pubDate>Sat, 13 Dec 2026 08:00:00 GMT</pubDate></item>'
    + '<item><title>No date</title><link>https://archlinux.org/news/nodate/</link></item>'
    + '</channel></rss>';

test("parseNews: title (entities decoded), archlinux.org https links only, RFC 822 dates; undated items dropped", () => {
    const n = U.parseNews(FEED);
    assert.deepEqual(n.map(i => i.title), ["Manual intervention for foo & bar", "Old news", "Phishing"]);
    assert.equal(n[0].link, "https://archlinux.org/news/foo/");
    assert.equal(n[2].link, "");
    assert.equal(n[0].time, Date.parse("2026-12-10T12:00:00Z"));
    assert.equal(U.rfc822("Sat, 13 Dec 2026 15:00:00 -0300"), Date.parse("2026-12-13T18:00:00Z"));
    assert.ok(Number.isNaN(U.rfc822("soon")));
});

test("pacmanTime: the last full upgrade line, local offset applied; other lines → null", () => {
    assert.equal(U.pacmanTime("[2026-12-05T09:12:33+0700] [PACMAN] starting full system upgrade"), Date.parse("2026-12-05T09:12:33+07:00"));
    assert.equal(U.pacmanTime(""), null);
    assert.equal(U.pacmanTime("garbage"), null);
});

test("parse: news since the last upgrade (newest first); without pacman.log the last 14 days; no feed → none", () => {
    const now = Date.parse("2026-12-14T00:00:00Z");
    const base = "@helper paru\n@repo\nfoo 1-1 -> 1-2\n@code 0\n";
    const withNews = (last) => base + "@lastupgrade\n" + last + "\n@news\n" + FEED + "\n\n@newsend\n";
    const r = U.parse(withNews("[2026-12-05T00:00:00+0000] [PACMAN] starting full system upgrade"), now);
    assert.deepEqual(r.news.map(i => i.title), ["Phishing", "Manual intervention for foo & bar"]);
    assert.equal(r.count, 1);
    assert.deepEqual(U.parse(withNews(""), now).news.map(i => i.title), ["Phishing", "Manual intervention for foo & bar", "Old news"]);
    assert.deepEqual(U.parse(base, now).news, []);
    assert.deepEqual(U.parse(withNews("[2026-12-13T09:00:00+0000] [PACMAN] starting full system upgrade"), now).news, []);
});

test("NEWS: one curl with a time cap, appended after CHECK", () => {
    assert.match(U.NEWS, /curl -sfL --max-time 10/);
    assert.match(U.NEWS, /starting full system upgrade/);
    assert.ok(U.NEWS.startsWith("; "));
});

test("parseNews: a title can never carry markup (escaped or nested tags), whatever the feed sends", () => {
    const U = require("../lib/updates.js");
    const item = t => "<rss><channel><item><title>" + t + "</title><link>https://archlinux.org/news/x/</link><pubDate>Sat, 13 Dec 2025 18:03:21 +0000</pubDate></item></channel></rss>";
    for (const t of ["&lt;script&gt;alert(1)&lt;/script&gt;x", "<scr<script>ipt>y", "&lt;b&gt;bold&lt;/b&gt;", "<![CDATA[<img src=x onerror=1>z]]>"]) {
        const title = U.parseNews(item(t))[0].title;
        assert.ok(!/[<>]/.test(title), JSON.stringify(t) + " → " + JSON.stringify(title));
    }
    assert.equal(U.parseNews(item("glibc 2.41 &amp; ‘a &lt; b’ needs manual intervention"))[0].title, "glibc 2.41 & ‘a ‹ b’ needs manual intervention");
});

// audit 7 R3#L6: the Update button ran paru -Syu at once — while the background Quickshell rebuild
// (a root service) held pacman's lock, it failed with "unable to lock database". The command now waits
// for the lock (10 min at most, saying so once), then runs as given — its words passed as arguments
test("waitLock: the upgrade waits for pacman's lock, then runs the command as given (audit 7 R3#L6)", () => {
    const { spawnSync } = require("node:child_process");
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const a = U.waitLock(["paru", "-Syu"], "waiting 'x' $(y)");
    assert.equal(a[0], "sh");
    assert.deepEqual(a.slice(-3), ["waiting 'x' $(y)", "paru", "-Syu"]);
    assert.doesNotMatch(a[2], /paru|waiting/, "command and words never in the script text");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-lock-"));
    try {
        const lock = path.join(d, "db.lck"); fs.writeFileSync(lock, "");
        const script = a[2].replace("/var/lib/pacman/db.lck", lock);
        const t0 = Date.now();
        const r = spawnSync("sh", ["-c", `(sleep 1; rm -f "${lock}") & sh -c '${script.replace(/'/g, "'\\''")}' sh "msg" sh -c 'test -e "$0" && echo HELD || echo FREE' "${lock}"`], { encoding: "utf8" });
        assert.ok(Date.now() - t0 >= 900, "waited");
        assert.match(r.stdout, /^msg\n/);
        assert.match(r.stdout, /FREE/);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

// audit 7 R1: a fresh install has no "starting full system upgrade" in pacman.log — grep prints nothing,
// so "@news" comes right after "@lastupgrade". It was read as the upgrade line and the news never parsed
// (the test above had a blank line there that the real CHECK never prints)
test("parse: with no upgrade in pacman.log yet (nothing between @lastupgrade and @news), the news of the last 14 days", () => {
    const now = Date.parse("2026-12-14T00:00:00Z");
    const real = "@helper paru\n@repo\n@code 2\n@lastupgrade\n@news\n" + FEED + "\n\n@newsend\n";
    assert.deepEqual(U.parse(real, now).news.map(i => i.title), ["Phishing", "Manual intervention for foo & bar", "Old news"]);
    // the shell's own CHECK + NEWS script, run with no pacman.log: the same shape
    const { execFileSync } = require("node:child_process");
    const out = execFileSync("sh", ["-c", 'echo "@lastupgrade"; grep -a "starting full system upgrade" /nonexistent/pacman.log 2>/dev/null | tail -n 1; echo "@news"'], { encoding: "utf8" });
    assert.equal(out, "@lastupgrade\n@news\n");
});

// audit 8 R5#F2: parseNews was quadratic (lazy regex from every "<item" to the end, a RegExp per tag):
// 600 KB of "<item " took 8 s in the UI thread (curl's size cap misses a chunked reply)
test("parseNews: broken or huge feeds cost next to nothing", () => {
    const U = require("../lib/updates.js");
    for (const x of ["<item ".repeat(100000), "<item>" + "<title ".repeat(50000) + "</item>", "<item>".repeat(100000) + "</item>"]) {
        const t = Date.now(); U.parseNews(x);
        // (a wide margin: the quadratic cost was seconds; 150 ms flapped on a busy CI machine — audit 9 R1-L10)
        assert.ok(Date.now() - t < 1000, "took " + (Date.now() - t) + " ms");
    }
    assert.deepEqual(U.parseNews("<item ".repeat(1000)), []);
    const ok = U.parseNews('<rss><channel><item><title>A &amp; B</title><link>https://archlinux.org/news/a/</link><pubDate>Mon, 14 Dec 2026 10:00:00 +0000</pubDate></item><item ><title><![CDATA[C]]></title><link>http://x</link><pubDate>Mon, 14 Dec 2026 11:00:00 +0000</pubDate></item><itemx><title>no</title></itemx></channel></rss>');
    assert.deepEqual(ok.map(i => i.title + "|" + i.link), ["A & B|https://archlinux.org/news/a/", "C|"]);
});

// audit 8 R4#L5: turning the Arch news on again showed none until the next check (up to 6 h later)
test("Updates.qml: the news turned on again are fetched now", () => {
    const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Updates.qml"), "utf8");
    assert.match(s, /onNewsOnChanged: if \(newsOn && enabled && !\(result\.news \?\? \[\]\)\.length\) \{ lastCheck = 0; check\(false\); \}/);
});

// audit 9 R5-L3: a title of 2 MB was decoded whole before being cut to 200 characters (277 ms of "<"
// in the UI thread); only the start is decoded now
test("parseNews: a huge title is cut before it is decoded", () => {
    const U = require("../lib/updates.js");
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../lib/updates.js"), "utf8");
    assert.match(src, /_text\(m\[0\]\.slice\(0, \d+\)\)/);
    const one = U.parseNews("<item><title>" + "a".repeat(2000000) + "</title><pubDate>Mon, 14 Dec 2026 10:00:00 +0000</pubDate></item>");
    assert.equal(one.length, 1); assert.equal(one[0].title.length, 200);
});

// audit 9 R4-12: news turned on while a check ran (one started without them): that check was skipped and
// the news stayed empty until the next one, hours later. A check that ran without the news asked for
// now is followed by one with them.
test("Updates.qml: news turned on during a check are fetched right after it", () => {
    const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Updates.qml"), "utf8");
    assert.match(s, /property bool withNews/);
    assert.match(s, /proc\.withNews = root\.newsOn/);
    assert.match(s, /if \(root\.newsOn && !proc\.withNews\)/);
});
