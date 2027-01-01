"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const P = require("../lib/pdf.js");
const { make } = require("./lib/pdfmake.js");

const root = path.join(__dirname, "..");
const A4 = [595, 842], WIDE = [842, 595];

test("layout: pages of any size stacked, found again by their place, the same on 10000 pages", () => {
    const l = P.layout([A4, WIDE, A4], 2, 0);
    assert.deepEqual(l.tops, [12, 12 + 1684 + 12, 12 + 1684 + 12 + 1190 + 12]);
    assert.equal(l.width, 1684);
    assert.equal(P.layout([A4, WIDE], 1, 90).width, 842);
    assert.equal(P.pageAt(l.tops, 0), 0);
    assert.equal(P.pageAt(l.tops, 1708), 1);
    assert.deepEqual(P.shown(l, 1600, 200), { first: 0, last: 1 });
    assert.deepEqual(P.shown(P.layout([], 1, 0), 0, 100), { first: 0, last: -1 });
    const big = P.layout(Array(10000).fill(A4), 1, 0);
    assert.equal(P.pageAt(big.tops, big.tops[7777] + 5), 7777);
});

test("slotPage: a page keeps its slot while the window moves over it", () => {
    for (let first = 0; first < 20; first++) {
        const seen = [0, 1, 2, 3, 4].map(s => P.slotPage(s, 5, first, 22));
        assert.deepEqual(seen.filter(p => p >= 0).sort((a, b) => a - b), [0, 1, 2, 3, 4].map(k => first + k).filter(p => p < 22));
        seen.forEach((p, s) => p >= 0 && assert.equal(p % 5, s));
    }
});

test("turn: a point goes to its turned place and back; the seen part of a page, and whether it is covered", () => {
    for (const rot of [0, 90, 180, 270]) { const t = P.turn(10, 20, A4, rot); assert.deepEqual(P.unturn(t[0], t[1], A4, rot), [10, 20]); }
    assert.deepEqual(P.turn(0, 0, A4, 90), [842, 0]);
    assert.deepEqual(P.seenPart(A4, 0, -50, 100, 200, 100, 10), [0, 90, 160, 120]);
    assert.deepEqual(P.seenPart(A4, 90, 0, 0, 100, 50, 0), [0, 742, 50, 100]);
    assert.equal(P.seenPart(A4, 0, 0, 900, 100, 100, 0), null);
    assert.equal(P.covers([0, 0, 100, 100], [10, 10, 90, 90]), true);
    assert.equal(P.covers([0, 0, 100, 100], [10, 10, 95, 90]), false);
    assert.equal(P.covers(null, [0, 0, 1, 1]), false);
    assert.equal(P.slotsFor([A4], 1, 0, 900), 5);
    assert.equal(P.slotsFor([[1, 1]], 0.1, 0, 5000), 60);
});

test("zoom: steps, limits and fits", () => {
    assert.equal(P.zoomStep(1, 1), 1.1);
    assert.equal(P.zoomStep(1.234, -1), 1.1);
    assert.equal(P.zoomStep(8, 1), 8);
    assert.equal(P.zoomStep(0.1, -1), 0.1);
    assert.equal(P.fitZoom("width", [A4], 0, 0, 595 * P.UNIT + 24, 100), 1);
    assert.equal(P.fitZoom("page", [A4], 0, 0, 5000, 421 * P.UNIT + 24), 0.5);
    assert.equal(P.fitZoom("width", [A4], 0, 90, 842 * P.UNIT + 24, 100), 1);
    assert.equal(P.fitZoom("width", [], 0, 0, 100, 100), 1);
    assert.ok(P.baseScale(A4, 8) * 842 <= 2600.001);
    assert.equal(P.baseScale(A4, 1.5), 1.5);
});

const ROW = [0, 0, 10, 10, 10, 0, 20, 10, 20, 0, 20, 10, 0, 20, 10, 30, 10, 20, 20, 30];

test("selection: the caret snaps to the nearest letter, boxes join per line, an empty letter counts for nothing", () => {
    assert.equal(P.caretAt(ROW, 2, 5), 0);
    assert.equal(P.caretAt(ROW, 8, 5), 1);
    assert.equal(P.caretAt(ROW, 500, 5), 2);
    assert.equal(P.caretAt(ROW, 500, 500), 5);
    assert.equal(P.caretAt([], 5, 5), 0);
    assert.equal(P.over(ROW, 5, 5), true);
    assert.equal(P.over(ROW, 5, 15), false);
    assert.deepEqual(P.lineBoxes(ROW, 0, 5), [[0, 0, 20, 10], [0, 20, 20, 30]]);
    assert.deepEqual(P.lineBoxes(ROW, 4, 99), [[10, 20, 20, 30]]);
    assert.deepEqual(P.wordAt([2, 6], 9, 4), [3, 6]);
    assert.deepEqual(P.wordAt([2, 6], 9, 8), [7, 9]);
    assert.deepEqual(P.wordAt([2, 6], 9, 2), [2, 3]);
});

test("partOf: a selection over pages, dragged either way", () => {
    for (const sel of [[[1, 5], [3, 2]], [[3, 2], [1, 5]]]) {
        assert.equal(P.partOf(sel, 0, 9), null);
        assert.deepEqual(P.partOf(sel, 1, 9), [5, 9]);
        assert.deepEqual(P.partOf(sel, 2, 9), [0, 9]);
        assert.deepEqual(P.partOf(sel, 3, 9), [0, 2]);
    }
    assert.equal(P.partOf([[1, 5], [1, 5]], 1, 9), null);
    assert.equal(P.partOf(null, 1, 9), null);
});

test("links: only web and mail addresses leave the app", () => {
    assert.equal(P.safeUri("https://a.b/c?d=e#f"), "https://a.b/c?d=e#f");
    assert.equal(P.safeUri("mailto:a@b.c"), "mailto:a@b.c");
    for (const u of ["file:///etc/passwd", "javascript:alert(1)", "https://a b", "-x", "", null, "steam://run/1"]) assert.equal(P.safeUri(u), "", String(u));
    assert.equal(P.linkAt([{ rect: [0, 0, 5, 5], page: 1 }], 3, 3).page, 1);
    assert.equal(P.linkAt([{ rect: [0, 0, 5, 5] }], 9, 3), null);
});

test("outline: the current section, and rows with a closed branch", () => {
    const o = [{ title: "a", depth: 0, page: 0 }, { title: "b", depth: 1, page: 2 }, { title: "c", depth: 2, page: 3 }, { title: "d", depth: 0, uri: "x" }, { title: "e", depth: 0, page: 9 }];
    assert.equal(P.section(o, 0), 0);
    assert.equal(P.section(o, 8), 2);
    assert.equal(P.section(o, 9), 4);
    assert.equal(P.section([], 9), -1);
    assert.deepEqual(P.openRows(o, {}).map(r => r.title), ["a", "b", "c", "d", "e"]);
    assert.deepEqual(P.openRows(o, { 0: true }).map(r => [r.title, r.shut]), [["a", true], ["d", false], ["e", false]]);
    assert.deepEqual(P.openRows(o, { 1: true }).map(r => r.title), ["a", "b", "d", "e"]);
});

test("print: page ranges are checked, a file named like an option stays a file", () => {
    assert.equal(P.pageRange(" 1 - 3, 7 ", 9), "1-3,7");
    assert.equal(P.pageRange("", 9), "");
    for (const bad of ["0", "3-1", "10", "a", "1,,2", "-3"]) assert.equal(P.pageRange(bad, 9), null, bad);
    assert.deepEqual(P.printArgv("/-x.pdf", "HP", "1-3", 2, "x").slice(4), ["-d", "HP", "-P", "1-3", "-n", "2", "-t", "x", "--", "/-x.pdf"]);
    assert.deepEqual(P.printArgv("/x.pdf", "", "", NaN, "x").slice(4), ["-n", "1", "-t", "x", "--", "/x.pdf"]);
});

test("state: a round trip, a hostile file gives the defaults, the oldest place goes first", () => {
    let s = P.keepPlace({ side: "thumbs", dark: true, places: {} }, "/a.pdf", { page: 4, part: 0.5, zoom: 1.5, fit: "free", rot: 90, when: 1 });
    assert.deepEqual(P.loadState(P.saveState(s)), s);
    for (let i = 0; i < P.MAX_PLACES; i++) s = P.keepPlace(s, "/n" + i, { page: 1, part: 0, zoom: 1, fit: "width", rot: 0, when: 10 + i });
    assert.equal(P.placeOf(s, "/a.pdf"), null);
    assert.equal(Object.keys(s.places).length, P.MAX_PLACES);
    for (const bad of ["", "{", "null", "[]", '{"v":1,"side":"evil","places":{"a":{},"/b":null,"/c":{"page":-1}}}']) assert.deepEqual(P.loadState(bad), { side: "", dark: false, places: {} }, bad);
    assert.equal(P.placeOf(P.loadState(""), "constructor"), null);
});

const python = spawnSync("python3", ["-I", "-c", 'import gi, cairo; gi.require_version("Poppler", "0.18"); from gi.repository import Poppler']).status === 0;
const worker = async (bytes, asks, until = "") => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-pdf-t-"));
    try {
        fs.writeFileSync(path.join(d, "a #é.pdf"), bytes);
        fs.mkdirSync(path.join(d, "out"));
        const p = spawn("python3", ["-I", path.join(root, "scripts/pdf-worker.py"), path.join(d, "a #é.pdf"), path.join(d, "out")], { stdio: ["pipe", "pipe", "ignore"], timeout: 30000 });
        let text = "";
        p.stdout.setEncoding("utf8").on("data", t => { text += t; if (until && text.includes(until)) p.stdin.end(); });
        p.stdin.write(asks.map(a => (typeof a === "string" ? a : JSON.stringify(a)) + "\n").join(""));
        if (!until) p.stdin.end();
        const status = await new Promise(done => p.on("close", done));
        const out = text.trim().split("\n").map(P.message);
        const images = Object.fromEntries(fs.readdirSync(path.join(d, "out")).map(f => [f, fs.readFileSync(path.join(d, "out", f))]));
        return { status, out, of: ev => out.filter(m => m.ev === ev), images };
    } finally { fs.rmSync(d, { recursive: true }); }
};
const LOCKED = fs.readFileSync(path.join(__dirname, "fixtures/locked.pdf"));
const TEXT = ["Nguyễn Huệ đi chợ\nthứ hai 搜索文字", "trang giữa", "Đường phố NGUYEN hue"];

test("worker: pages, outline, links and text come out right", { skip: !python && "no poppler-glib" }, async () => {
    const r = await worker(make(TEXT), [{ op: "open" }, { op: "text", page: 0 }, { op: "grab", from: [0, 0], to: [2, 5] }]);
    assert.equal(r.status, 0);
    const open = r.of("open")[0];
    assert.deepEqual(open.pages, [[612, 792], [612, 792], [612, 792]]);
    assert.deepEqual(open.outline.map(o => [o.title, o.depth, o.page, Math.round(o.y)]), [["One", 0, 0, 92], ["Two", 1, 2, 0]]);
    const t = r.of("text")[0];
    assert.equal(t.rects.length, t.chars * 4);
    assert.deepEqual(t.links.map(l => [l.rect.map(Math.round), l.uri || l.page]).sort(), [[[100, 672, 200, 692], "https://example.org/x"], [[300, 672, 400, 692], 2]].sort());
    assert.equal(r.of("grab")[0].text.replace(/\n+/g, "|"), "Nguyễn Huệ đi chợ|thứ hai 搜索文字|trang giữa|Đường");
});

test("worker: a search without marks finds every spelling, one with marks only its own, Chinese and line breaks too", { skip: !python && "no poppler-glib" }, async () => {
    const find = async text => { const r = await worker(make(TEXT), [{ op: "open" }, { op: "find", id: 5, text }], text.trim() && '"ev":"found"'); return [r.of("hits").map(h => [h.page, h.hits.length]), r.of("found")[0]?.total]; };
    assert.deepEqual(await find("nguyen hue"), [[[0, 1], [2, 1]], 2]);
    assert.deepEqual(await find("Nguyễn"), [[[0, 1]], 1]);
    assert.deepEqual(await find("duong"), [[[2, 1]], 1]);
    assert.deepEqual(await find("搜索"), [[[0, 1]], 1]);
    assert.deepEqual(await find("chợ thứ"), [[[0, 1]], 1]);
    assert.deepEqual(await find("zzz"), [[], 0]);
    assert.deepEqual(await find("  "), [[], undefined]);
});

test("worker: a search goes on while pages are drawn; a new one replaces it", { skip: !python && "no poppler-glib" }, async () => {
    const r = await worker(make(TEXT), [{ op: "open" }, { op: "find", id: 1, text: "nguyen" }, { op: "render", id: 2, page: 0, scale: 1 }, { op: "find", id: 3, text: "trang" }], '"ev":"found"');
    assert.deepEqual(r.of("found").map(f => f.id), [3]);
    assert.equal(r.of("image").length, 1);
});

test("worker: images are whole, capped, clipped, inverted; bad asks do not stop it", { skip: !python && "no poppler-glib" }, async () => {
    const r = await worker(make(TEXT), [{ op: "render", id: 1, page: 0, scale: 1 }, { op: "open" }, "junk", "[1]", { op: "render", id: 2, page: 0, scale: 1 }, { op: "render", id: 3, page: 0, scale: 500 },
        { op: "render", id: 4, page: 0, scale: 4, clip: [0, 0, 100, 50] }, { op: "render", id: 5, page: 0, scale: 0.1, dark: true }, { op: "render", id: 6, page: 44, scale: 1 }, { op: "render", id: "../x", page: 0, scale: 1 },
        { op: "render", id: 7, page: 0 }, { op: "render", id: 8, page: 0, scale: 0.1 }, { op: "drop", id: 8 }, { op: "nope" }]);
    assert.equal(r.status, 0);
    const size = f => [r.images[f].readInt32LE(18), -r.images[f].readInt32LE(22)];
    assert.deepEqual(size("2.bmp"), [612, 792]);
    assert.ok(size("3.bmp")[0] * size("3.bmp")[1] <= 41e6);
    assert.deepEqual(size("4.bmp"), [400, 200]);
    assert.equal(r.images["2.bmp"].length, 54 + 612 * 792 * 4);
    assert.ok(r.images["2.bmp"][54] === 255 && r.images["5.bmp"][54] < 40);
    assert.deepEqual(Object.keys(r.images).sort(), ["2.bmp", "3.bmp", "4.bmp", "5.bmp"]);
    assert.equal(r.of("image").find(i => i.id === 6).file, "");
    assert.deepEqual(r.of("failed").map(f => f.id), ["../x", 7]);
});

test("worker: a locked file asks for its password, a broken one says so", { skip: !python && "no poppler-glib" }, async () => {
    const r = await worker(LOCKED, [{ op: "open" }, { op: "text", page: 0 }, { op: "open", secret: "no" }]);
    assert.deepEqual(r.out.map(m => m.why), ["secret", "secret"]);
    const ok = await worker(LOCKED, [{ op: "open" }, { op: "open", secret: "abc" }, { op: "grab", from: [1, 0], to: [1, 5] }, { op: "paper" }]);
    assert.deepEqual(Object.keys((await worker(make(TEXT), [{ op: "open" }, { op: "paper" }, { op: "drop", paper: true }])).images), []);
    assert.deepEqual(ok.out.map(m => m.why || m.text || m.ev), ["secret", "open", "trang", "step", "step", "step", "paper"]);
    assert.deepEqual((await worker(ok.images["print.pdf"], [{ op: "open" }])).of("open")[0].pages.length, 3);
    assert.equal((await worker(Buffer.from("%PDF-1.4 junk"), [{ op: "open" }])).out[0].why, "broken");
    assert.equal((await worker(make(TEXT).subarray(0, 400), [{ op: "open" }])).out[0].why, "broken");
});

test("worker: a printout that fails halfway leaves no unlocked file", { skip: !python && "no poppler-glib" }, () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-pdfp-"));
    try {
        const src = `import importlib.util, os, sys
spec = importlib.util.spec_from_file_location("w", sys.argv[1])
w = importlib.util.module_from_spec(spec); spec.loader.exec_module(w)
class Page:
    def get_size(self): return 100, 100
    def render_for_printing(self, c): raise w.cairo.Error("stop")
class File:
    def get_n_pages(self): return 2
    def get_page(self, i): return Page()
doc = w.Doc("", sys.argv[2]); doc.doc = File()
try: doc.do({"op": "paper"})
except w.cairo.Error: print("failed", os.listdir(sys.argv[2]))`;
        const r = spawnSync("python3", ["-I", "-B", "-c", src, path.join(root, "scripts/pdf-worker.py"), d], { encoding: "utf8" });
        assert.equal(r.stdout, "failed []\n", r.stderr);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("pdf-open.sh: only its own runtime folder, only its own files, clears what dead windows left", async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-pdfo-")), sh = path.join(root, "scripts/pdf-open.sh"), run = d + "/run";
    const env = { ...process.env, PATH: d + ":" + process.env.PATH, XDG_RUNTIME_DIR: run };
    try {
        const go = (file, out) => spawnSync("bash", [sh, file, out], { encoding: "utf8", input: "", env });
        fs.mkdirSync(run);
        fs.writeFileSync(d + "/a.pdf", "x");
        fs.writeFileSync(d + "/bwrap", "#!/bin/sh\nexit 0\n", { mode: 0o755 });
        for (const out of [run + "/other", run + "/sell-pdf-test-99999999", run + "/sell-pdf-", run + "/x/sell-pdf-1", d + "/sell-pdf-1", run + "/../sell-pdf-1", run + "/sell-pdf-1/"]) assert.equal(go(d + "/a.pdf", out).status, 2, out);
        assert.equal(go("a.pdf", run + "/sell-pdf-1").status, 2);
        assert.equal(go(d + "/none.pdf", run + "/sell-pdf-1").stdout, '{"ev":"bad","why":"missing"}\n');
        fs.mkdirSync(d + "/mine", { mode: 0o755 });
        fs.symlinkSync(d + "/mine", run + "/sell-pdf-5");
        assert.equal(go(d + "/a.pdf", run + "/sell-pdf-5").stdout, '{"ev":"bad","why":"tools"}\n');
        assert.equal(fs.statSync(d + "/mine").mode & 0o777, 0o755);
        const put = (name, ...files) => { fs.mkdirSync(run + "/" + name); for (const f of files) fs.writeFileSync(run + "/" + name + "/" + f, "x"); };
        put("sell-pdf-999999999", "1.bmp", "print.pdf");
        put("sell-pdf-999999998", "1.bmp", "1-mine.bmp", "thesis.odt");
        put("sell-pdf-" + process.pid, "1.bmp");
        put("sell-pdf-notes-999999999", "1.bmp");
        go(d + "/a.pdf", run + "/sell-pdf-77");
        assert.deepEqual(fs.readdirSync(run).sort(), ["sell-pdf-5", "sell-pdf-" + process.pid, "sell-pdf-999999998", "sell-pdf-notes-999999999"].sort());
        assert.deepEqual(fs.readdirSync(run + "/sell-pdf-999999998").sort(), ["1-mine.bmp", "thesis.odt"]);
        fs.writeFileSync(d + "/bwrap", "#!/bin/sh\nexec sleep 1\n", { mode: 0o755 });
        const p = spawn("bash", [sh, d + "/a.pdf", run + "/sell-pdf-78"], { env, stdio: "ignore" });
        const gone = new Promise(done => p.on("exit", done));
        for (let i = 0; i < 100 && !fs.existsSync(run + "/sell-pdf-78"); i++) await new Promise(done => setTimeout(done, 20));
        fs.writeFileSync(run + "/sell-pdf-78/print.pdf", "x");
        await new Promise(done => setTimeout(done, 300));
        p.kill("SIGTERM");
        await gone;
        assert.equal(fs.existsSync(run + "/sell-pdf-78"), false, "a stopped window leaves no pages behind");
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("PdfWindow: one printout at a time, freed when the reader fails", () => {
    const w = fs.readFileSync(path.join(root, "modules/apps/pdf/PdfWindow.qml"), "utf8"), r = fs.readFileSync(path.join(root, "modules/apps/pdf/PdfReader.qml"), "utf8");
    assert.match(w, /readonly property bool printing: printJob !== null \|\| sender\.running/);
    assert.match(w, /function printOut\(\): void \{\s*if \(printing\) \{ say\([^\n]*return; \}/);
    assert.match(r, /function restart\(\): void \{\s*endPaper\(\);/);
    assert.match(r, /function paper\(\): void \{ busy = true; slow\.restart\(\);/);
    assert.match(r, /id: slow; interval: 30000; onTriggered: \{ proc\.signal\(15\); hard\.restart\(\); \}/);
    assert.match(r, /function endPaper\(\): void \{ if \(!busy\) return; busy = false; watch\(\); heard\(\{ ev: "failed", op: "paper" \}\); \}/);
});

test("PdfReader: drawing and printing share one deadline, neither stops it for the other", () => {
    const qml = fs.readFileSync(path.join(root, "modules/apps/pdf/PdfReader.qml"), "utf8");
    const code = qml.match(/^ {4}function [^\n]*(?:\}$|\n[\s\S]*?\n {4}\}$)/gm).join("\n")
        .replace(/^ *(function \w+)\(([^)]*)\): \w+/gm, (_, name, args) => name + "(" + args.replace(/: \w+/g, "") + ")");
    const fresh = () => {
        const c = { live: true, busy: false, now: null, queue: [], broken: {}, serial: 0, folder: "", on: false, proc: { running: true, write() {} }, heard() {}, opened() {}, refused() {}, console };
        c.slow = { restart() { c.on = true; }, stop() { c.on = false; } };
        require("node:vm").runInNewContext(code, c);
        return c;
    };
    const who = { got() {}, failed() {} };
    let c = fresh();
    c.ask(who, { page: 0, rank: 0 });
    c.paper();
    c.answer({ ev: "image", id: 1, file: "1.bmp" });
    assert.equal(c.on, true, "a page is done, the printout still has a deadline");
    c.answer({ ev: "paper", file: "print.pdf" });
    assert.equal(c.on, false);
    c = fresh();
    c.paper();
    c.ask(who, { page: 0, rank: 0 });
    c.answer({ ev: "paper", file: "print.pdf" });
    assert.equal(c.on, true, "the printout is done, the page still has a deadline");
    c.answer({ ev: "image", id: 1, file: "1.bmp" });
    assert.equal(c.on, false);
    c = fresh();
    c.paper();
    c.answer({ ev: "failed", op: "paper" });
    assert.equal(c.on, false, "a failed printout leaves no deadline on a healthy reader");
});

test("a print job belongs to the document its dialog was opened for, and opening another one cancels it", () => {
    const w = fs.readFileSync(path.join(__dirname, "../modules/apps/pdf/PdfWindow.qml"), "utf8");
    const part = (a, b) => w.slice(w.indexOf(a), w.indexOf(b, w.indexOf(a)));
    assert.match(part("function show(path", "function clearDoc"), /dropPrint\(\);[\s\S]*file = path;/);
    assert.match(w, /onFileChanged: \{ win\.stale = true; win\.dropPrint\(\); changed\.restart\(\); \}/, "at once, not after the reload delay");
    assert.match(part("function dropPrint", "\n    }"), /printCard\.open = false;[\s\S]*printJob = null;/);
    assert.match(w, /printJob = \{ printer: name, range, copies, file: printCard\.doc \};/);
    assert.match(part("function sendPrint", "\n    }"), /V\.nameOf\(j\.file\)/);
    assert.match(w, /else win\.sendPrint\(printCard\.doc\);/);
});

test("a file that changed on disk cannot be printed until its new pages are on screen", () => {
    const w = fs.readFileSync(path.join(__dirname, "../modules/apps/pdf/PdfWindow.qml"), "utf8");
    const part = (a, b) => w.slice(w.indexOf(a), w.indexOf(b, w.indexOf(a)));
    assert.match(w, /onFileChanged: \{ win\.stale = true; win\.dropPrint\(\); changed\.restart\(\); \}/);
    assert.match(part("function printOut", "\n    }"), /if \(stale\) \{ say\([^\n]*return; \}\n[^\n]*printCard\.begin/);
    assert.match(part("function begin(doc", "\n    }"), /stale = changed\.running \|\| feed\.wanted;/);
    assert.match(part("function refused(", "\n    }"), /stale = changed\.running \|\| feed\.wanted;/);
    assert.match(part("function clearDoc", "\n    }"), /stale = false;/);
});
