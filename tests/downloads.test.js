const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const D = require("../lib/downloads.js");
const root = path.join(__dirname, "..");

test("links: every http / https link of a pasted text, once, nothing else", () => {
    assert.deepEqual(D.links("xem https://a.b/x.iso rồi\n<http://c.d/y?z=1> https://a.b/x.iso (https://e.f/g)"), ["https://a.b/x.iso", "http://c.d/y?z=1", "https://e.f/g"]);
    assert.deepEqual(D.links("https://a.b/x_(1).zip"), ["https://a.b/x_(1).zip"]);
    for (const s of ["file:///etc/passwd", "javascript:alert(1)", "ftp://a/b", "https://", "http:///x", "", null, "a b"]) assert.deepEqual(D.links(s), [], String(s));
    assert.equal(D.links(Array.from({ length: 500 }, (_, i) => "https://a.b/" + i).join(" ")).length, 100);
    assert.ok(!D.isLink("https://a.b/x y"));
    assert.ok(!D.isLink("https://a.b/" + "x".repeat(9000)));
});

test("hashOf: SHA-256 and SHA-512, also as sha256sum prints them", () => {
    const h = "AB".repeat(32);
    assert.equal(D.hashOf(" " + h + "  file.iso\n"), h.toLowerCase());
    assert.equal(D.hashOf("c".repeat(128)), "c".repeat(128));
    for (const s of ["", "c".repeat(40), "g".repeat(64), null]) assert.equal(D.hashOf(s), "");
});

test("ticked: a late progress line does not bring back a download that was paused meanwhile", () => {
    const jobs = [{ id: 1, state: "paused", got: 5 }, { id: 2, state: "running", got: 5 }];
    assert.deepEqual(D.ticked(jobs, [{ id: 1, state: "running", got: 9 }, { id: 2, state: "running", got: 9 }]).map(j => [j.state, j.got]), [["paused", 5], ["running", 9]]);
});

test("shown: unfinished ones in the order of the queue, then the finished ones, the latest first", () => {
    const l = [{ id: 1, state: "done", ended: 10 }, { id: 2, state: "queued" }, { id: 3, state: "done", ended: 20 }, { id: 4, state: "failed" }];
    assert.deepEqual(D.shown(l, "all").map(j => j.id), [2, 4, 3, 1]);
    assert.deepEqual(D.shown(l, "active").map(j => j.id), [2, 4]);
    assert.deepEqual(D.shown(l, "done").map(j => j.id), [3, 1]);
});

test("progress: unknown size, no speed, time left", () => {
    assert.equal(D.part({ state: "running", size: -1, got: 9 }), 0);
    assert.equal(D.part({ state: "running", size: 10, got: 5 }), 0.5);
    assert.equal(D.part({ state: "done", size: -1, got: 0 }), 1);
    assert.equal(D.secondsLeft({ state: "running", size: 100, got: 0, rate: 0 }), -1);
    assert.equal(D.clock(D.secondsLeft({ state: "running", size: 100, got: 0, rate: 1 })), "1:40");
    assert.equal(D.clock(3725), "1:02:05");
    assert.equal(D.clock(-1), "");
});

test("actions: data that no longer matches the server is only downloaded anew, never continued", () => {
    for (const t of ["changed", "lost", "hash"]) assert.ok(!D.actions({ state: "failed", trouble: t }).includes("resume"), t);
    assert.ok(D.actions({ state: "failed", trouble: "denied" }).includes("relink"));
    for (const s of ["queued", "running", "waiting", "paused", "failed", "done"]) assert.ok(D.actions({ state: s }).includes("remove"), s);
});

test("every trouble and refusal the program can send has words, in three languages", () => {
    const go = f => fs.readFileSync(path.join(root, "get", f), "utf8");
    const codes = new Set([...go("internal/fetch/fetch.go").matchAll(/^\t[A-Z]\w+\s+= "(\w+)"$/gm)].map(m => m[1]));
    const { DICT } = require("../lib/i18n.js");
    assert.ok(codes.size > 7);
    for (const c of codes) assert.ok(D.TROUBLES[c], c);
    for (const s of [...Object.values(D.TROUBLES), ...Object.values(D.REFUSALS)]) assert.equal(DICT[s]?.length, 2, s);
});


test("parse: only events", () => {
    for (const s of ["", "x", "[]", "null", '{"a":1}', '{"ev":1}']) assert.equal(D.parse(s), null);
    assert.equal(D.parse('{"ev":"tick"}').ev, "tick");
});

test("given: the links the app is started with are taken, and nothing that is not a link", () => {
    const e = { SELL_APP_ARGC: "4", SELL_APP_ARG0: "https://a.b/x", SELL_APP_ARG1: "/etc/passwd", SELL_APP_ARG2: "http://c.d/y z", SELL_APP_ARG3: "http://c.d/y" };
    assert.deepEqual(D.given(k => e[k]), ["https://a.b/x", "http://c.d/y"]);
    assert.deepEqual(D.given(() => null), []);
    const w = fs.readFileSync(path.join(root, "modules/apps/get/GetWindow.qml"), "utf8");
    assert.match(w, /D\.given\(k => Quickshell\.env\(k\)\)/);
});

test("addForm: a typed hash that is not SHA-256/512 blocks the download instead of being dropped (AGY-01)", () => {
    const h = "a".repeat(64);
    assert.deepEqual(D.addForm("https://x/a", ""), { links: ["https://x/a"], hashShown: true, badHash: false, hash: "", ready: true });
    assert.deepEqual(D.addForm("https://x/a", h.toUpperCase() + "  a.iso"), { links: ["https://x/a"], hashShown: true, badHash: false, hash: h, ready: true });
    assert.equal(D.addForm("https://x/a", h.slice(1) + "g").ready, false);
    assert.equal(D.addForm("https://x/a", h.slice(1) + "g").badHash, true);
    assert.equal(D.addForm("https://x/a", "   ").ready, true);
    assert.deepEqual(D.addForm("https://x/a https://x/b", "zz"), { links: ["https://x/a", "https://x/b"], hashShown: false, badHash: false, hash: "", ready: true });
    assert.equal(D.addForm("", h).ready, false);
});

test("GetWindow takes the add form's readiness and hash from addForm only", () => {
    const qml = fs.readFileSync(path.join(__dirname, "../modules/apps/get/GetWindow.qml"), "utf8");
    assert.doesNotMatch(qml, /D\.hashOf\(/);
    assert.match(qml, /D\.addForm\(/);
});

test("a video: playlists are known by their name, the choices follow what the page offers", () => {
    assert.ok(D.looksVideo("https://x.example/a/master.m3u8?t=1"));
    assert.ok(!D.looksVideo("https://x.example/a.zip?x=.m3u8"));
    assert.deepEqual(D.qualities({ heights: [1080, 720] }), [0, 1080, 720, -1]);
    assert.deepEqual(D.qualities(null), []);
    assert.deepEqual(D.mediaOf({ quality: 0, subs: [] }), {});
    assert.deepEqual(D.mediaOf({ quality: 720, subs: ["vi"], sound: "mp3" }), { quality: 720, subs: ["vi"] });
    assert.deepEqual(D.mediaOf({ quality: 0, subs: ["vi"], loose: true, box: "mkv", login: "edge" }), { login: "edge", box: "mkv", subs: ["vi"], loose: true });
    assert.deepEqual(D.mediaOf({ quality: -1, subs: ["vi"], loose: true, box: "mkv", sound: "mp3" }), { quality: -1, sound: "mp3" });
    const list = { entries: [{ url: "https://v.example/1" }], heights: [], subs: [] };
    assert.deepEqual(D.qualities(list), [0, 2160, 1440, 1080, 720, 480, -1]);
    assert.deepEqual(D.subsOf(list), ["vi", "en"]);
    assert.deepEqual(D.subsOf({ subs: ["fr"] }), ["fr"]);
    assert.deepEqual(D.toggled(D.toggled([], "vi"), "vi"), []);
});
