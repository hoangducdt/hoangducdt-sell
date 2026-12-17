const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("../lib/onlinewall.js");

// trimmed from real answers (2026-12-16)
const BING = JSON.stringify({ images: [
    { startdate: "20261216", urlbase: "/th?id=OHR.Pokljuka_EN-US7749486814", title: "Snow and alpenglow", copyright: "Spruce forest, Pokljuka, Slovenia (© 24K-Production/Alamy)", copyrightlink: "https://www.bing.com/search?q=Pokljuka" },
    { startdate: "20261215", urlbase: "/th?id=OHR.Bad/../x", title: "odd" },
    { startdate: "20261214" }] });
const WH = JSON.stringify({ data: [
    { id: "gjxzk7", url: "https://wallhaven.cc/w/gjxzk7", purity: "sfw", dimension_x: 4000, dimension_y: 3000, file_type: "image/jpeg",
      path: "https://w.wallhaven.cc/full/gj/wallhaven-gjxzk7.jpg", thumbs: { small: "https://th.wallhaven.cc/small/gj/gjxzk7.jpg", large: "https://th.wallhaven.cc/lg/gj/gjxzk7.jpg" } },
    { id: "nsfw01", purity: "sketchy", dimension_x: 1920, dimension_y: 1080, path: "https://w.wallhaven.cc/full/ns/wallhaven-nsfw01.png", thumbs: { large: "https://th.wallhaven.cc/lg/ns/nsfw01.jpg" } },
    { id: "evil01", purity: "sfw", dimension_x: 1920, dimension_y: 1080, path: "https://evil.example/x.jpg", thumbs: { large: "https://th.wallhaven.cc/lg/e/evil01.jpg" } }],
    meta: { current_page: 1, last_page: 752 } });
const WM = JSON.stringify({ continue: { gcmcontinue: "file|abc|123", continue: "gcmcontinue||" }, query: { pages: [
    { pageid: 194793055, ns: 6, title: "File:Chabelita tricolor.jpg", imageinfo: [{ width: 3434, height: 2289, mime: "image/jpeg",
      thumburl: "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9e/C.jpg/500px-C.jpg",
      url: "https://upload.wikimedia.org/wikipedia/commons/9/9e/C.jpg?utm_source=commons.wikimedia.org",
      descriptionurl: "https://commons.wikimedia.org/wiki/File:Chabelita_tricolor.jpg" }] },
    { pageid: 2, ns: 6, title: "File:Tall.jpg", imageinfo: [{ width: 1000, height: 3000, mime: "image/jpeg", thumburl: "https://thumb.wikimedia.org/t.jpg", url: "https://upload.wikimedia.org/t.jpg" }] },
    { pageid: 3, ns: 6, title: "File:Clip.webm", imageinfo: [{ width: 3840, height: 2160, mime: "video/webm", thumburl: "https://thumb.wikimedia.org/v.jpg", url: "https://upload.wikimedia.org/v.webm" }] },
    { pageid: 204903599, ns: 4, title: "Commons:Featured pictures/az" }] } });

test("onlinewall: request URLs — SFW only on Wallhaven, the query encoded, paging", () => {
    assert.equal(O.requestUrl("bing", {}), "https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=8&mkt=en-US");
    const w = O.requestUrl("wallhaven", { query: "núi & sông", page: 3 });
    assert.match(w, /^https:\/\/wallhaven\.cc\/api\/v1\/search\?/);
    assert.match(w, /purity=100/);
    assert.match(w, /q=n%C3%BAi%20%26%20s%C3%B4ng/);
    assert.match(w, /page=3/);
    assert.match(O.requestUrl("wallhaven", {}), /sorting=toplist/);
    const m = O.requestUrl("wikimedia", { cont: "file|abc|123" });
    assert.match(m, /^https:\/\/commons\.wikimedia\.org\/w\/api\.php\?/);
    assert.match(m, /gcmcontinue=file%7Cabc%7C123/);
    assert.equal(O.requestUrl("nope", {}), "");
});

test("onlinewall: Bing — UHD file, small thumb, odd ids dropped", () => {
    const r = O.parse("bing", BING);
    assert.equal(r.items.length, 1);
    assert.deepEqual(r.items[0], { source: "bing", id: "Pokljuka_EN-US7749486814", title: "Snow and alpenglow",
        credit: "Spruce forest, Pokljuka, Slovenia (© 24K-Production/Alamy)", w: 3840, h: 2160,
        thumb: "https://www.bing.com/th?id=OHR.Pokljuka_EN-US7749486814_400x240.jpg",
        full: "https://www.bing.com/th?id=OHR.Pokljuka_EN-US7749486814_UHD.jpg", page: "https://www.bing.com/search?q=Pokljuka" });
    assert.equal(r.next, null);
});

test("onlinewall: Wallhaven — sfw only, files only from its own hosts, next page", () => {
    const r = O.parse("wallhaven", WH);
    assert.deepEqual(r.items.map(i => i.id), ["gjxzk7"]);
    assert.equal(r.items[0].full, "https://w.wallhaven.cc/full/gj/wallhaven-gjxzk7.jpg");
    assert.equal(r.items[0].thumb, "https://th.wallhaven.cc/lg/gj/gjxzk7.jpg");
    assert.equal(r.items[0].w, 4000);
    assert.equal(r.next, 2);
    assert.equal(O.parse("wallhaven", JSON.stringify({ data: [], meta: { current_page: 5, last_page: 5 } })).next, null);
});

test("onlinewall: Wikimedia — landscape still images only, continue token", () => {
    const r = O.parse("wikimedia", WM);
    assert.deepEqual(r.items.map(i => i.id), ["194793055"]);
    assert.equal(r.items[0].title, "Chabelita tricolor");
    assert.equal(r.items[0].full, "https://upload.wikimedia.org/wikipedia/commons/9/9e/C.jpg");
    assert.equal(r.next, "file|abc|123");
});

test("onlinewall: junk in, nothing out", () => {
    for (const s of ["bing", "wallhaven", "wikimedia", "x"])
        for (const t of ["", "null", "[]", "{", "{\"data\": 5}", "{\"images\": [null]}", "{\"query\": {\"pages\": [null]}}"])
            assert.deepEqual(O.parse(s, t).items, [], s + " " + t);
});

test("onlinewall: allowed hosts are https and the sources' own", () => {
    assert.equal(O.allowed("https://upload.wikimedia.org/a.jpg"), true);
    assert.equal(O.allowed("https://w.wallhaven.cc/full/a.png"), true);
    assert.equal(O.allowed("http://w.wallhaven.cc/full/a.png"), false);
    assert.equal(O.allowed("https://w.wallhaven.cc.evil.example/a.png"), false);
    assert.equal(O.allowed("https://evil.example/?u=https://www.bing.com/"), false);
    assert.equal(O.allowed("https://user@www.bing.com/x"), false);
    assert.equal(O.allowed(""), false);
});

test("onlinewall: file names — source + id + the file's own extension, nothing else", () => {
    assert.equal(O.fileName({ source: "wallhaven", id: "gjxzk7", full: "https://w.wallhaven.cc/full/gj/wallhaven-gjxzk7.png" }), "wallhaven-gjxzk7.png");
    assert.equal(O.fileName({ source: "bing", id: "Pokljuka_EN-US7749486814", full: "https://www.bing.com/th?id=OHR.P_UHD.jpg" }), "bing-Pokljuka_EN-US7749486814.jpg");
    assert.equal(O.fileName({ source: "wikimedia", id: "../../x", full: "https://upload.wikimedia.org/a.exe" }), "wikimedia-x.jpg");
    assert.equal(O.fileName({ source: "wikimedia", id: "", full: "" }), "");
});

test("onlinewall: download argv — https only, a size cap, .part then rename, paths as arguments", () => {
    const a = O.downloadArgv("https://w.wallhaven.cc/full/a.jpg", "/home/u/Pictures/Wallpapers/online", "wallhaven-a.jpg");
    assert.equal(a[0], "sh");
    assert.match(a[2], /--proto =https/);
    assert.match(a[2], /--proto-redir =https/);
    assert.match(a[2], /--max-filesize/);
    assert.match(a[2], /\.part/);
    assert.deepEqual(a.slice(3), ["sh", "/home/u/Pictures/Wallpapers/online", "wallhaven-a.jpg", "https://w.wallhaven.cc/full/a.jpg"]);
    assert.deepEqual(O.fetchArgv("https://www.bing.com/x").slice(0, 2), ["curl", "-fsS"]);
    assert.ok(O.fetchArgv("https://www.bing.com/x").includes("=https"));
});

// 6.71.1: the picker's Online filter — the library's card shape, and never reached by Tab (no network unasked)
test("picker: online tiles are the library's skewed cards; Tab skips the Online filter", () => {
    const fs = require("node:fs");
    const strip = fs.readFileSync(__dirname + "/../modules/wallpaper/OnlineStrip.qml", "utf8");
    const pick = fs.readFileSync(__dirname + "/../modules/wallpaper/WallpaperPicker.qml", "utf8");
    assert.match(strip, /SkewClip \{/);
    assert.match(strip, /skew: -0\.28/);
    assert.match(pick, /filters\.filter\(f => f\.id !== "online"\)/);
    assert.match(pick, /OnlineStrip \{/);
});
