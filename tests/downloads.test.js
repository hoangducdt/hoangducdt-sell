const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const D = require("../lib/downloads.js");
const root = path.join(__dirname, "..");

test("links: every supported link of a pasted text, once, nothing else", () => {
    assert.deepEqual(D.links("xem https://a.b/x.iso rồi\n<http://c.d/y?z=1> https://a.b/x.iso (https://e.f/g)"), ["https://a.b/x.iso", "http://c.d/y?z=1", "https://e.f/g"]);
    assert.deepEqual(D.links("ftp://a/b"), ["ftp://a/b"]);
    assert.deepEqual(D.links("https://a.b/x_(1).zip"), ["https://a.b/x_(1).zip"]);
    for (const s of ["file:///etc/passwd", "javascript:alert(1)", "https://", "http:///x", "", null, "a b"]) assert.deepEqual(D.links(s), [], String(s));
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
    const codes = new Set(["internal/fetch/fetch.go", "internal/torrent/task.go"].flatMap(f => [...go(f).matchAll(/^\t[A-Z]\w+\s+= "(\w+)"$/gm)].map(m => m[1])));
    for (const c of ["torrent", "libtorrent"]) assert.ok(codes.has(c), c);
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

test("torrents: magnets and local .torrent files are taken with links, a dropped file as its path", () => {
    const m = "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=a%20b";
    assert.deepEqual(D.links("https://a.b/x " + m + " /home/u/Tải xuống/x.torrent file:///home/u/c%20d.torrent"), ["https://a.b/x", m, "/home/u/c d.torrent"]);
    assert.deepEqual(D.sources(["file:///home/u/T%E1%BA%A3i/x.torrent", "/tmp/y.torrent", m]), ["/home/u/Tải/x.torrent", "/tmp/y.torrent", m]);
    for (const s of ["magnet:?dn=x", "magnet:?xt=urn:sha1:abc", "relative.torrent", "/etc/passwd", "file:///etc/passwd", "file://host/x.torrent", "/a/../x.torrent"]) assert.deepEqual(D.links(s), [], s);
    assert.ok(D.isTorrent(m) && D.isTorrent("/x/y.TORRENT") && D.isTorrent("https://a/b.torrent?x=1") && !D.isTorrent("https://a/b.torrent.html") && !D.isTorrent("https://a/b.iso"));
    const e = { SELL_APP_ARGC: "2", SELL_APP_ARG0: m, SELL_APP_ARG1: "file:///tmp/z.torrent" };
    assert.deepEqual(D.given(k => e[k]), [m, "/tmp/z.torrent"]);
});

test("torrents: a seeding one says so, offers only what fits, and its files are picked before it starts", () => {
    const seeding = { state: "running", torrent: true, seeding: true, size: 10, got: 10, up: 2048, sent: 4096, peers: 3 };
    assert.deepEqual(D.actions(seeding), ["files", "folder", "pause", "remove", "erase"]);
    assert.ok(!D.actions({ state: "failed", trouble: "network", torrent: true }).includes("relink"));
    assert.ok(D.actions({ state: "paused", torrent: true }).includes("files"));
    assert.equal(D.part(seeding), 1);
    assert.equal(D.secondsLeft(seeding), -1);
    assert.equal(D.totalRate([seeding, { state: "running", rate: 5 }]), 5);
    assert.equal(D.phase(seeding), "seeding");
    assert.equal(D.phase({ state: "running", torrent: true, pick: true, size: 0 }), "pick");
    assert.equal(D.phase({ state: "running", torrent: true, size: -1 }), "meta");
    assert.equal(D.phase({ state: "running" }), "");
    const f = D.fileTree([{ path: "g/a.bin", size: 4 }, { path: "g/.pad/1", size: 9, pad: true }, { path: "g/s/c.txt", size: 7 }], [true, false, false], [4, 0, 2]);
    assert.deepEqual(f.map(x => [x.index, x.name, x.dir, x.want, x.part]), [[0, "a.bin", "g", true, 1], [2, "c.txt", "g/s", false, 2 / 7]]);
    assert.equal(D.wantedSize(f, [true, false, true]), 11);
    assert.deepEqual(D.wantAll(f, 3, false), [false, false, false]);
    assert.deepEqual(D.wantAll(f, 3, true), [true, false, true]);
});

test("torrents: tracker lists typed in the settings keep only announce links", () => {
    assert.deepEqual(D.trackerLines("udp://a:1/announce\n\nhttps://b/x  javascript:x\nudp://a:1/announce\nfile:///x\nwss://c/d"), ["udp://a:1/announce", "https://b/x", "wss://c/d"]);
    assert.deepEqual(D.SEED_RATIOS[0], 0);
    assert.ok(D.ENCRYPTION.includes("force") && D.ENCRYPTION.includes("off") && D.ENCRYPTION.includes("allow"));
});

test("app.sh get: a magnet stays a magnet and a .torrent file is given by its full path; the app opens both", () => {
    const os = require("node:os"), { spawnSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-get-")), log = path.join(d, "log");
    try {
        fs.writeFileSync(path.join(d, "qs"), '#!/bin/sh\n[ "$6" = raise ] && { echo ok; exit 0; }\nprintf "%s|" "$7" >> "$LOG"; echo ok\n', { mode: 0o755 });
        const m = "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=x";
        spawnSync("bash", [path.join(root, "scripts/app.sh"), "get", m, "a b.torrent", "https://a/b"], { cwd: d, env: { ...process.env, PATH: d + ":" + process.env.PATH, LOG: log } });
        assert.equal(fs.readFileSync(log, "utf8"), m + "|" + path.join(fs.realpathSync(d), "a b.torrent") + "|https://a/b|");
    } finally { fs.rmSync(d, { recursive: true }); }
    const desk = fs.readFileSync(path.join(root, "assets/apps/dev.hoangducdt.sell.get.desktop"), "utf8");
    assert.match(desk, /^MimeType=.*application\/x-bittorrent;.*x-scheme-handler\/magnet;/m);
});

test("torrents: the choice follows the files once they are known, and never a reply that has none yet", () => {
    assert.equal(D.chosenFrom({ files: null }), null);
    assert.equal(D.chosenFrom({}), null);
    const f = [{ path: "g/a", size: 1 }, { path: "g/.pad/0", size: 3, pad: true }, { path: "g/b", size: 2 }];
    assert.deepEqual(D.chosenFrom({ files: f }), [true, false, true]);
    assert.deepEqual(D.chosenFrom({ files: f, want: [false, false, true] }), [false, false, true]);
    assert.deepEqual(D.chosenFrom({ files: f, want: [true] }), [true, false, true]);
    const w = fs.readFileSync(path.join(root, "modules/apps/get/GetTorrent.qml"), "utf8");
    assert.match(w, /D\.chosenFrom\(m\)/);
});

test("torrents: seeds and peers show how many are connected and, when known, how many there are", () => {
    assert.equal(D.swarm({ seeds: 2, peers: 5, swarmSeeds: 40, swarmPeers: -1 }), "2 (40) / 5");
    assert.equal(D.swarm({}), "0 / 0");
});

test("recognizes eD2k files and Bilibili video pages", () => {
    const link = "ed2k://|file|example.txt|4|" + "a".repeat(32) + "|/";
    assert.deepEqual(D.links(link), [link]);
    const full = link.slice(0, -1) + "h=ABCDEF|/|sources,1.2.3.4:4662|/";
    assert.deepEqual(D.links(full), [full]);
    assert.deepEqual(D.links("ed2k://|server|example|80|/"), []);
    assert.ok(D.looksVideo("https://www.bilibili.com/video/BV1xx"));
    assert.ok(!D.looksVideo("https://www.bilibili.com.example/video/BV1xx"));
});

test("an eD2k job says it is looking for people until one is found, and its link cannot be replaced", () => {
    const j = { donkey: true, state: "running", size: 100, got: 10 };
    assert.equal(D.phase(j), "search");
    assert.equal(D.phase({ ...j, peers: 2 }), "");
    assert.equal(D.phase({ ...j, state: "paused" }), "");
    assert.deepEqual(D.actions({ ...j, state: "failed", trouble: "amule" }), ["resume", "restart", "remove"]);
    assert.match(D.troubleText("amule"), /amule/);
    assert.match(D.refusalText("amule"), /amule/);
    assert.match(D.refusalText("kept"), /giữ lại/);
});

test("shown: a search by name or address, without accents or case", () => {
    const l = [{ id: 1, state: "queued", name: "Đường về.mkv", url: "https://a.b/1" }, { id: 2, state: "done", name: "x.iso", url: "https://cachyos.org/x.iso" }];
    assert.deepEqual(D.shown(l, "all", "duong MKV").map(j => j.id), [1]);
    assert.deepEqual(D.shown(l, "all", "cachy").map(j => j.id), [2]);
    assert.deepEqual(D.shown(l, "active", "cachy"), []);
    assert.equal(D.shown(l, "all", "  ").length, 2);
});

test("copied: only text that is nothing but links to files", () => {
    assert.deepEqual(D.copied(" https://a.b/x.iso\nhttps://a.b/y.zip?k=1 "), ["https://a.b/x.iso", "https://a.b/y.zip?k=1"]);
    for (const s of ["https://a.b/x.iso rất hay", "https://a.b/", "https://a.b", "https://a.b/page.html", "https://a.b/read/me", "", null]) assert.deepEqual(D.copied(s), [], String(s));
    assert.equal(D.copied("magnet:?xt=urn:btih:" + "a".repeat(40)).length, 1);
});

test("headers: known ones by name, the rest as typed, a broken line is told", () => {
    assert.deepEqual(D.headers("cookie: a=b; c=d\nReferer: https://a.b/\n\nX-Key:  1 "), { cookie: "a=b; c=d", page: "https://a.b/", more: "X-Key: 1" });
    assert.deepEqual(D.headers(""), {});
    for (const s of ["no colon", "a b: c", "x:"]) assert.equal(D.headers(s), null, s);
});

test("what all of them can do together", () => {
    assert.ok(D.anyToPause([{ state: "queued" }]) && !D.anyToPause([{ state: "running", seeding: true }, { state: "done" }]));
    assert.ok(D.anyToResume([{ state: "failed", trouble: "network" }]) && !D.anyToResume([{ state: "failed", trouble: "hash" }, { state: "running" }]));
    assert.ok(D.actions({ state: "done" }).includes("erase") && !D.actions({ state: "queued" }).includes("erase"));
});

test("a link given from outside carries nothing of the form that is open", () => {
    const m = "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567";
    assert.deepEqual(D.plainAdds(D.links("https://b/x " + m), "", ""), [{ op: "add", url: "https://b/x", hash: "", dir: "" }, { op: "add", url: m, dir: "", pick: true }]);
    const src = fs.readFileSync(path.join(root, "modules/apps/get/GetWindow.qml"), "utf8");
    assert.match(src, /function add\(url: string\): string \{ return win\.give\(url\) \? "ok" : "no"; \}/);
    assert.match(src, /function give\(text: string\): int \{\s*const l = D\.links\(text\);\s*if \(!l\.length\) say\([^\n]*\);\s*for \(const m of D\.plainAdds\(l, "", ""\)\) link\.send\(m\);\s*return l\.length;\s*\}/);
});

test("the parts of a download: who gets the view, and what each part is called", () => {
    assert.deepEqual([{ state: "running" }, { state: "paused" }, { state: "done" }, { state: "running", torrent: true }, { state: "running", media: true }, { state: "running", donkey: true }, null].map(D.splits), [true, true, false, false, false, false, false]);
    const m = { parts: [{ from: 0, to: 100, at: 100, state: "done" }, { from: 100, to: 300, at: 150, rate: 9, state: "run" }, { from: 300, to: 400, at: 300, state: "idle" }] };
    assert.deepEqual(D.pieces(m, "running").map(p => [p.n, p.got, p.size, p.rate, p.state]), [[1, 100, 100, 0, "done"], [2, 50, 200, 9, "run"], [3, 0, 100, 0, "idle"]]);
    assert.deepEqual(["paused", "failed", "queued"].map(s => D.pieces(m, s)[2].state), ["paused", "failed", "idle"]);
    assert.deepEqual(D.pieces({ parts: [{ from: 0, to: -1, at: 5, state: "run" }] }, "running")[0].size, -1);
    assert.deepEqual(D.pieces(null, "running"), []);
    assert.deepEqual(D.listedPieces(D.pieces(m, "running"), false).map(p => p.n), [2, 3]);
    assert.deepEqual(D.listedPieces(D.pieces(m, "running"), true).map(p => p.n), [2, 3, 1]);
    for (const s of ["done", "run", "slow", "new", "wait", "idle", "paused", "failed"]) assert.ok(D.PART_TEXTS[s], s);
});

test("the map joins finished parts that touch and marks where each line writes; the grid covers the file once", () => {
    const list = D.pieces({ parts: [{ from: 0, to: 100, at: 100, state: "done" }, { from: 100, to: 200, at: 200, state: "done" }, { from: 200, to: 300, at: 250, state: "run" }, { from: 300, to: 400, at: 300, state: "wait" }] }, "running");
    assert.deepEqual(D.spans(list, 400), [{ x: 0, w: 0.5, state: "done" }, { x: 0.5, w: 0.125, state: "run" }]);
    assert.deepEqual(D.cells(list, 400, 8).map(c => [c.state, c.part]), [["done", 0], ["done", 0], ["done", 1], ["done", 1], ["run", 2], ["run", 2], ["left", 3], ["left", 3]]);
    assert.deepEqual([D.spans(list, -1), D.cells(list, 0, 8)], [[], []]);
});
