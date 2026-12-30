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
