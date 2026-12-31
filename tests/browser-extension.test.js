"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const R = require("../browser/rules.js");

const dir = path.join(__dirname, "../browser");
const read = (f) => fs.readFileSync(path.join(dir, f), "utf8");
const settings = { ...R.defaults };

test("the largest picture of a set is taken, addresses with commas stay whole", () => {
    assert.equal(R.largest("a.jpg 320w, /b.jpg 1280w, c.jpg 640w", "https://x.example/p/"), "https://x.example/b.jpg");
    assert.equal(R.largest("a.jpg, b.jpg 2x", "https://x.example/"), "https://x.example/b.jpg");
    assert.equal(R.largest("https://c.example/w_1,h_2/a.jpg 1x, https://c.example/w_3,h_4/a.jpg 2x", "https://x.example/"), "https://c.example/w_3,h_4/a.jpg");
    assert.equal(R.largest("", "https://x.example/"), "");
});

test("media without a direct address is not offered", () => {
    assert.equal(R.mediaLink({ tagName: "VIDEO", currentSrc: "blob:https://x.example/1", src: "" }, "https://x.example/"), "");
    assert.equal(R.mediaLink({ tagName: "IMG", currentSrc: "data:image/png;base64,AA", src: "data:image/png;base64,AA" }, "https://x.example/"), "");
    assert.equal(R.mediaLink({ tagName: "VIDEO", currentSrc: "", src: "", querySelectorAll: () => [{ src: "v.mp4" }] }, "https://x.example/"), "https://x.example/v.mp4");
});

test("a download is left to the browser when Sell could not repeat it", () => {
    const item = { url: "https://x.example/f.zip", fileSize: 5 << 20 };
    assert.equal(R.takes(item, settings, "GET"), true);
    assert.equal(R.takes(item, settings, undefined), true);
    assert.equal(R.takes(item, settings, "POST"), false);
    assert.equal(R.takes({ ...item, incognito: true }, settings, "GET"), false);
    assert.equal(R.takes({ ...item, url: "blob:https://x.example/1" }, settings, "GET"), false);
    assert.equal(R.takes({ ...item, fileSize: 10 }, settings, "GET"), false);
    assert.equal(R.takes({ ...item, fileSize: -1 }, settings, "GET"), true);
    assert.equal(R.takes(item, { ...settings, catch: false }, "GET"), false);
    assert.equal(R.takes({ ...item, referrer: "https://keep.example/a" }, { ...settings, skip: ["keep.example"] }, "GET"), false);
    assert.equal(R.takes({ ...item, referrer: "" }, { ...settings, skip: [new URL(item.url).hostname] }, "GET"), false);
    assert.equal(R.takes({ ...item, fileSize: 10 }, { ...settings, smallest: 0 }, "GET"), true);
    assert.equal(R.streamName("https://v.example/a/m%20x.m3u8?k=1"), "m x.m3u8");
});

test("cookies: only those of the whole domain may follow a redirect to another server", () => {
    assert.equal(R.cookieShared([{ name: "own", value: "1", domain: "www.example.com", hostOnly: true, path: "/" },
        { name: "shared", value: "2", domain: ".example.com", hostOnly: false, path: "/", secure: false },
        { name: "safe", value: "4", domain: "example.com", hostOnly: false, path: "/files", secure: true },
        { name: "odd", value: "a\tb", domain: ".example.com", hostOnly: false, path: "/" }]), "example.com\t/files\t1\tsafe=4\n=www.example.com\t/\t\town=1\nexample.com\t/\t\tshared=2");
});

test("cookies: a list too long for the downloader is left out, the cookie line still goes", () => {
    const many = n => Array.from({ length: n }, (_, i) => ({ name: "c" + i, value: "x".repeat(300), domain: ".example.com", path: "/a/b/c" }));
    assert.equal(R.cookieShared(many(250)), "");
    assert.ok(R.cookieShared(many(20)).length > 6000 && R.cookieLine(many(250)).length > 65536);
});

test("cookies: the most exact path wins", () => {
    assert.equal(R.cookieLine([{ name: "a", value: "1", path: "/" }, { name: "a", value: "2", path: "/p" }, { name: "b", value: "3", path: "/" }]), "a=2; b=3");
});

test("the button stays inside the window", () => {
    const size = { width: 200, height: 32 }, view = { width: 800, height: 600 };
    assert.deepEqual(R.place({ right: 500, top: 100 }, view, size), { left: 292, top: 108 });
    assert.deepEqual(R.place({ right: 2000, top: -50 }, view, size), { left: 592, top: 8 });
    assert.deepEqual(R.place({ right: 100, top: 0 }, view, size), { left: 0, top: 8 });
});

test("every text exists in the three languages and every text asked for exists", () => {
    const all = ["vi", "en", "zh_CN"].map((l) => JSON.parse(read(`_locales/${l}/messages.json`)));
    for (const m of all) assert.deepEqual(Object.keys(m), Object.keys(all[0]));
    const code = ["background.js", "button.js", "popup.js", "popup.html", "manifest.json"].map(read).join("\n");
    const asked = [...code.matchAll(/(?:say|getMessage)\("(\w+)"\)|data-t="(\w+)"|__MSG_(\w+)__/g)].map((m) => m[1] || m[2] || m[3]);
    assert.ok(asked.length > 10);
    for (const k of asked) assert.ok(all[0][k], k);
    for (const why of ["host", "service", "link", "twice", "dir", "visit"]) assert.ok(all[0][`why_${why}`], why);
});

test("a video that plays in pieces: the list is taken, never one piece", () => {
    assert.equal(R.streamKind("https://x.example/a/master.m3u8?t=1", ""), "list");
    assert.equal(R.streamKind("https://x.example/play", "application/vnd.apple.mpegurl; charset=utf-8"), "list");
    assert.equal(R.streamKind("https://x.example/a.mpd", "text/plain"), "list");
    assert.equal(R.streamKind("https://x.example/7.ts", "video/mp2t"), "");
    assert.equal(R.streamKind("https://x.example/7.m4s", "video/mp4"), "");
    assert.equal(R.streamKind("https://x.example/film.mp4", "video/mp4"), "file");
    assert.equal(R.streamKind("https://x.example/film.mp4", "video/mp4", true), "");
    assert.equal(R.streamKind("https://r1.example/videoplayback?id=1", "video/mp4"), "");
    assert.equal(R.streamKind("https://x.example/a.json", "application/json"), "");
});

test("of several lists the first one wins (the one that names the qualities), and a frame's own before others", () => {
    const seen = [{ url: "m", kind: "list", frame: 0 }, { url: "hi", kind: "list", frame: 0 }, { url: "ad", kind: "file", frame: 3, film: true }];
    assert.equal(R.bestStream(seen, 0).url, "m");
    assert.equal(R.bestStream(seen, 3).url, "ad");
    assert.equal(R.bestStream([{ url: "click.mp3", kind: "file", frame: 0 }], 0), null, "a sound of the page is not its video");
    assert.equal(R.bestStream([], 0), null);
    assert.deepEqual(R.videoWish("", null, "https://v.example/watch"), { url: "https://v.example/watch", media: {} });
    assert.deepEqual(R.videoWish("https://v.example/a.mp4", seen[0], "https://v.example/"), { url: "https://v.example/a.mp4" });
    assert.equal(R.remember(seen, { url: "x", kind: "list", frame: 0 }, 2).length, 2);
});

test("quality and format: only what Sell takes is asked for, the video's own heights come first", () => {
    assert.deepEqual(R.mediaOf({ quality: 720, box: "mp4", sound: "mp3" }), { quality: 720, box: "mp4" });
    assert.deepEqual(R.mediaOf({ quality: -1, box: "mp4", sound: "mp3" }), { quality: -1, sound: "mp3" });
    assert.deepEqual(R.mediaOf({ quality: 0, box: "exe" }), {});
    assert.deepEqual(R.heights({ heights: [360, 1080, 360, 720] }), [1080, 720, 360]);
    assert.deepEqual(R.heights(null), R.usual);
    const D = require("../lib/downloads.js");
    assert.deepEqual([R.boxes, R.sounds], [D.BOXES, D.SOUNDS]);
});

test("a video taken by its page is named by its own title, a stream by the tab", () => {
    const tab = { url: "https://v.example/watch", title: "(3) Phim - Trang" };
    assert.equal(R.titleFor({ url: tab.url, media: {} }, tab), "");
    assert.equal(R.titleFor({ url: "https://c.example/m.m3u8", media: {} }, tab), "(3) Phim - Trang");
    assert.equal(R.titleFor({ url: "https://c.example/a.mp4" }, tab), "");
});
