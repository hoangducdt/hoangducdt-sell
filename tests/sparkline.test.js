// 6.43: small graphs on the bar's resources module — bar.sysmon.graph: off | line | bar | gauge;
// swap as a resource; network speed scaled to its own recent peak.
const test = require("node:test");
const assert = require("node:assert/strict");
const G = require("../lib/sparkline.js");
const Sys = require("../lib/sysinfo.js");

test("style: the known ones, else off", () => {
    for (const s of ["line", "bar", "gauge", "off"]) assert.equal(G.style(s), s);
    assert.equal(G.style("pie"), "off");
    assert.equal(G.style(undefined), "off");
});

test("linePoints: the last n samples across w, 0 at the bottom, 1 at the top", () => {
    assert.deepEqual(G.linePoints([0, 1, 0.5], 20, 10, 3), [{ x: 0, y: 10 }, { x: 10, y: 0 }, { x: 20, y: 5 }]);
    // fewer samples than n: right-aligned (new samples come in on the right)
    assert.deepEqual(G.linePoints([1], 20, 10, 3), [{ x: 20, y: 0 }]);
    assert.deepEqual(G.linePoints([], 20, 10, 3), []);
    assert.deepEqual(G.linePoints([5, -1, NaN], 20, 10, 3), [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 10 }]);
});

test("bars: one per sample, height share of h, a minimum of 1 px", () => {
    assert.deepEqual(G.bars([0, 1, 0.5], 12, 10, 3, 1), [{ x: 0, w: 3, h: 1 }, { x: 4, w: 3, h: 10 }, { x: 8, w: 3, h: 5 }]);
});

test("scaleNet: rx + tx per sample over the window's peak (at least 64 KB/s, so idle stays flat)", () => {
    assert.deepEqual(G.scaleNet([{ rx: 100000, tx: 0 }, { rx: 50000, tx: 50000 }, { rx: 0, tx: 0 }]), [1, 1, 0]);
    assert.deepEqual(G.scaleNet([{ rx: 32768, tx: 0 }]), [0.5]);
    assert.deepEqual(G.scaleNet(null), []);
});

test("swap: memInfo reads it, resourceRead shows it; a machine without swap → no value", () => {
    const m = Sys.memInfo("MemTotal: 1000 kB\nMemAvailable: 500 kB\nSwapTotal: 400 kB\nSwapFree: 100 kB\n");
    assert.equal(m.swapUsage, 0.75);
    assert.equal(Sys.resourceRead("swap", { mem: m }).text, "75%");
    assert.equal(Sys.resourceRead("swap", { mem: Sys.memInfo("MemTotal: 1 kB\nMemAvailable: 1 kB\n") }).value, null);
    assert.ok(Sys.resourceList(["swap"], []).includes("swap"));
});

test("6.43.1 custom modules: graph kept from the config (else off); pushSample keeps the last n of 0..100 as 0..1", () => {
    const CM = require("../lib/custommods.js");
    assert.equal(CM.normalize([{ command: "x", graph: "line" }])[0].graph, "line");
    assert.equal(CM.normalize([{ command: "x", graph: "pie" }])[0].graph, "off");
    assert.equal(CM.normalize([{ command: "x" }])[0].graph, "off");
    assert.deepEqual(G.pushSample([0.1, 0.2], 50, 2), [0.2, 0.5]);
    assert.deepEqual(G.pushSample(null, 150, 3), [1]);
    assert.deepEqual(G.pushSample([0.3], -1, 3), [0.3], "no percentage: nothing added");
});

test("BarSysmon still shows each item's number beside its graph (regression: 6.43.1 cut the text out)", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/bar/BarSysmon.qml"), "utf8");
    assert.match(src, /StyledText \{[^}]*text: parent\.modelData\.text/s);
});
