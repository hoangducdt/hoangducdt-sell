const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../lib/widgets.js");

test("types catalogue: every type has category, size, label", () => {
    for (const t of Object.keys(W.TYPES)) {
        const d = W.TYPES[t];
        assert.ok(d.label && d.icon && W.CATEGORIES.some(c => c.id === d.category), t);
        assert.ok(d.w > 0 && d.h > 0, t);
    }
});

test("snap rounds to the grid", () => {
    assert.equal(W.snap(13, 8), 16);
    assert.equal(W.snap(11, 8), 8);
    assert.equal(W.snap(-3, 8), 0);
});

test("clampRect keeps widgets on screen and above minimum size", () => {
    assert.deepEqual(W.clampRect({ x: -10, y: 900, w: 5000, h: 10 }, 1920, 1080), { x: 0, y: 900, w: 1920, h: 48 });
    assert.deepEqual(W.clampRect({ x: 100, y: 100, w: 200, h: 100 }, 1920, 1080), { x: 100, y: 100, w: 200, h: 100 });
});

test("newWidget: unique id, centred, type defaults", () => {
    const a = W.newWidget("clock", "DP-1", [], 1920, 1080);
    assert.equal(a.type, "clock");
    assert.equal(a.screen, "DP-1");
    assert.ok(a.id);
    assert.equal(a.x, W.snap((1920 - a.w) / 2, 8));
    const b = W.newWidget("clock", "DP-1", [a], 1920, 1080);
    assert.notEqual(a.id, b.id);
    assert.equal(W.newWidget("nope", "DP-1", [], 1920, 1080), null);
});

test("ids are unique across screens: a widget added on another screen, and duplicates already saved (4.5)", () => {
    // the editor finds the selected widget by id — a twin on the other screen showed its options
    const fs = require("node:fs"), path = require("node:path");
    const src = fs.readFileSync(path.join(__dirname, "../services/Widgets.qml"), "utf8");
    assert.match(src, /W\.newWidget\(type, screen\.name, list,/, "add() must check ids against every screen");
    const saved = [{ id: "usage-4", screen: "A" }, { id: "clock-1", screen: "A" }, { id: "usage-4", screen: "B" }, { id: "usage-4-2", screen: "B" }];
    const fixed = W.uniqueIds(saved);
    assert.deepEqual(fixed.map(w => w.id), ["usage-4", "clock-1", "usage-4-3", "usage-4-2"]);
    assert.equal(fixed[2].screen, "B");
    assert.strictEqual(W.uniqueIds(fixed)[0], fixed[0]);   // nothing to fix → same objects
    assert.deepEqual(W.uniqueIds(fixed), fixed);
});

test("migrateLegacy turns old desktop clock/weather/visualiser settings into widgets", () => {
    const ws = W.migrateLegacy({ clock: { enabled: true, position: "top-left", face: "minimal" }, weather: { enabled: true }, visualiser: { enabled: true, height: 300, style: "bars" } }, "DP-1", 2560, 1440, 40);
    assert.deepEqual(ws.map(w => w.type), ["clock", "weather", "visualiser"]);
    assert.equal(ws[0].options.style, "minimal");
    assert.equal(ws[2].w, 2560);
    assert.equal(ws[2].y + ws[2].h, 1440);
    assert.deepEqual(W.migrateLegacy({ clock: { enabled: false }, weather: { enabled: false }, visualiser: { enabled: false } }, "DP-1", 100, 100, 0), []);
});

test("every type declares an option schema whose defaults match options", () => {
    for (const t of Object.keys(W.TYPES)) {
        const d = W.TYPES[t];
        assert.ok(Array.isArray(d.schema), t + " has schema");
        for (const s of d.schema) {
            assert.ok(["toggle", "choice", "multi", "text", "lines", "slider", "rows"].includes(s.kind), t + "." + s.key);
            assert.ok(s.key in d.options, t + "." + s.key + " has default");
            if (s.kind === "choice" || s.kind === "multi" || s.kind === "rows") assert.ok(Array.isArray(s.choices) || s.source, t + "." + s.key + " choices");
        }
    }
});

test("opt falls back to the type default", () => {
    assert.equal(W.opt({ type: "clock", options: {} }, "style"), "big");
    assert.equal(W.opt({ type: "clock", options: { style: "digital" } }, "style"), "digital");
    assert.deepEqual(W.opt({ type: "usage" }, "metrics"), ["cpu", "gpu", "ram"]);
    assert.equal(W.opt({ type: "nope" }, "x"), undefined);
});

test("toggleMulti keeps order of choices and never empties", () => {
    const ch = ["cpu", "gpu", "ram", "disk"];
    assert.deepEqual(W.toggleMulti(["ram", "cpu"], "disk", ch), ["cpu", "ram", "disk"]);
    assert.deepEqual(W.toggleMulti(["cpu", "ram"], "cpu", ch), ["ram"]);
    assert.deepEqual(W.toggleMulti(["cpu"], "cpu", ch), ["cpu"]);
});

test("panelSide puts the options panel on the side away from the widget", () => {
    assert.equal(W.panelSide({ x: 1500, w: 300 }, 1920), "left");
    assert.equal(W.panelSide({ x: 100, w: 300 }, 1920), "right");
});

test("usageRows: explicit rows are cleaned, legacy metrics migrate (net gets its own row)", () => {
    assert.deepEqual(W.usageRows({ rows: [["cpu", "bogus", "cpu"], [], ["net"]] }), [["cpu"], ["net"]]);
    assert.deepEqual(W.usageRows({ metrics: ["cpu", "temp", "net", "ram"] }), [["cpu", "ram"], ["net"]]);
    assert.deepEqual(W.usageRows({}), [["cpu", "gpu", "ram"]]);
    assert.deepEqual(W.usageRows({ rows: [] }), [["cpu"]]);   // never empty
});

test("toggleMetric adds (net on a new row, others to the first non-net row) or removes", () => {
    assert.deepEqual(W.toggleMetric([["cpu"]], "net"), [["cpu"], ["net"]]);
    assert.deepEqual(W.toggleMetric([["net"], ["cpu"]], "ram"), [["net"], ["cpu", "ram"]]);
    assert.deepEqual(W.toggleMetric([["cpu", "ram"], ["net"]], "ram"), [["cpu"], ["net"]]);
    assert.deepEqual(W.toggleMetric([["cpu"], ["net"]], "net"), [["cpu"]]);
    assert.deepEqual(W.toggleMetric([["cpu"]], "cpu"), [["cpu"]]);    // last one stays
    assert.deepEqual(W.toggleMetric([["net"]], "disk"), [["net"], ["disk"]]);
});

test("moveMetric: left/right within a row, up/down across rows (new row at the ends)", () => {
    const r = [["cpu", "gpu", "ram"], ["net"]];
    assert.deepEqual(W.moveMetric(r, "gpu", "left"), [["gpu", "cpu", "ram"], ["net"]]);
    assert.deepEqual(W.moveMetric(r, "ram", "right"), r);
    assert.deepEqual(W.moveMetric(r, "ram", "down"), [["cpu", "gpu"], ["net", "ram"]]);
    assert.deepEqual(W.moveMetric(r, "net", "down"), [["cpu", "gpu", "ram"], ["net"]]);   // alone on the last row
    assert.deepEqual(W.moveMetric(r, "cpu", "up"), [["cpu"], ["gpu", "ram"], ["net"]]);
    assert.deepEqual(W.moveMetric([["cpu"], ["net"]], "net", "up"), [["cpu", "net"]]);
    assert.deepEqual(W.moveMetric([["cpu", "net"]], "net", "down"), [["cpu"], ["net"]]);
    assert.deepEqual(W.moveMetric(r, "nope", "up"), r);
});

test("usageRows accepts array-likes (QML hands lists over as non-Array objects)", () => {
    const like = a => { const o = { length: a.length }; a.forEach((v, i) => o[i] = v); return o; };
    assert.deepEqual(W.usageRows({ rows: like([like(["cpu"]), like(["net"])]) }), [["cpu"], ["net"]]);
    assert.deepEqual(W.usageRows({ metrics: like(["ram", "net"]) }), [["ram"], ["net"]]);
});

test("usage cells: per-cell look, several disks, vram; old 'disk' becomes disk:<path>", () => {
  assert.deepEqual(W.usageRows({ rows: [["cpu", "disk"], ["net"]], disk: "/mnt/F" }), [["cpu", "disk:/mnt/F"], ["net"]]);
  assert.deepEqual(W.usageRows({ rows: [["disk:/", "disk:/mnt/D", "disk:/", "vram"]] }), [["disk:/", "disk:/mnt/D", "vram"]]);
  assert.equal(W.lookOf({ layout: "bars", looks: { cpu: "text" } }, "cpu"), "text");
  assert.equal(W.lookOf({ layout: "bars" }, "ram"), "bars");
  assert.equal(W.lookOf({}, "ram"), "rings");
  assert.deepEqual(W.toggleMetric([["cpu"]], "disk:/mnt/E"), [["cpu", "disk:/mnt/E"]]);
  assert.deepEqual(W.toggleMetric([["cpu"]], "vram"), [["cpu", "vram"]]);
});

test("setCell swaps a disk cell's mount in place (not onto one already shown)", () => {
  assert.deepEqual(W.setCell([["cpu", "disk:/"]], "disk:/", "disk:/mnt/D"), [["cpu", "disk:/mnt/D"]]);
  assert.deepEqual(W.setCell([["disk:/", "disk:/mnt/D"]], "disk:/", "disk:/mnt/D"), [["disk:/", "disk:/mnt/D"]]);
});

test("moveCell drops a cell at row/index; past the last row makes a new row; empty rows vanish", () => {
  const r = [["cpu", "gpu"], ["ram"], ["net"]];
  assert.deepEqual(W.moveCell(r, "cpu", 1, 1), [["gpu"], ["ram", "cpu"], ["net"]]);
  assert.deepEqual(W.moveCell(r, "ram", 0, 0), [["ram", "cpu", "gpu"], ["net"]]);
  assert.deepEqual(W.moveCell(r, "gpu", 3, 0), [["cpu"], ["ram"], ["net"], ["gpu"]]);
  assert.deepEqual(W.moveCell(r, "cpu", 0, 2), [["gpu", "cpu"], ["ram"], ["net"]]);
  assert.deepEqual(r, [["cpu", "gpu"], ["ram"], ["net"]]);
});

test("parseMounts: real data disks, one per device, no /boot or /efi", () => {
  const t = "/ /dev/nvme0n1p2[/@] btrfs \n/home /dev/nvme0n1p2[/@home] btrfs \n/boot /dev/nvme0n1p1 vfat \n/mnt/G /dev/sdb1 btrfs G\n/mnt/D /dev/nvme2n1p1 btrfs D\n";
  assert.deepEqual(W.parseMounts(t), [{ path: "/", label: "" }, { path: "/mnt/D", label: "D" }, { path: "/mnt/G", label: "G" }]);
});

test("snapCorner: a visualiser sticks to the nearest screen corner (below the bar on top)", () => {
  assert.deepEqual(W.snapCorner({ x: 100, y: 800, w: 900, h: 200 }, 2560, 1080, 40), { x: 0, y: 880, w: 900, h: 200, corner: "bottom-left" });
  assert.deepEqual(W.snapCorner({ x: 1500, y: 100, w: 900, h: 200 }, 2560, 1080, 40), { x: 1660, y: 40, w: 900, h: 200, corner: "top-right" });
  assert.deepEqual(W.snapCorner({ x: 1500, y: 700, w: 900, h: 200 }, 2560, 1080, 0), { x: 1660, y: 880, w: 900, h: 200, corner: "bottom-right" });
  assert.equal(W.cornerOf({ x: 0, y: 40, w: 10, h: 10 }, 2560, 1080), "top-left");
});

// 4.7.10.4 (R3#7): widgets saved by monitor key, used by port
test("withScreens: maps every widget's screen, leaves the rest", () => {
    const list = [{ id: "a", type: "clock", screen: "LG A 1", x: 1, options: { s: 1 } }, { id: "b", type: "notes", screen: "DP-3" }];
    const ports = W.withScreens(list, s => s === "LG A 1" ? "DP-1" : s);
    assert.deepEqual(ports.map(w => w.screen), ["DP-1", "DP-3"]);
    assert.deepEqual(ports[0].options, { s: 1 });
    assert.equal(list[0].screen, "LG A 1");                       // not changed in place
    assert.deepEqual(W.withScreens(null, s => s), []);
});

test("rowGrows: rings and the network graph share the spare height; bars / numbers keep theirs", () => {
    assert.equal(W.rowGrows(["cpu", "ram"], { layout: "rings" }), true);
    assert.equal(W.rowGrows(["disk:/"], { layout: "rings", looks: { "disk:/": "bars" } }), false);
    assert.equal(W.rowGrows(["net"], { layout: "bars" }), true);
    assert.equal(W.rowGrows(["cpu", "gpu"], { layout: "text" }), false);
    assert.equal(W.rowGrows([], {}), false);
});

// 6.73.1: label · sticker · button
test("6.73.1: label, sticker and button types; the button runs its command through sh", () => {
    for (const t of ["label", "sticker", "button"]) assert.ok(W.TYPES[t], t);
    assert.equal(W.TYPES.button.interactive, true);
    assert.ok(!W.TYPES.label.interactive && !W.TYPES.sticker.interactive);
    assert.equal(W.TYPES.label.category, "deco");
    assert.deepEqual(W.buttonArgv("  "), null);
    assert.deepEqual(W.buttonArgv(null), null);
    assert.deepEqual(W.buttonArgv(" kitty -e btop "), ["sh", "-c", "kitty -e btop"]);
    // every new type has a view in WidgetBody (a type without one draws nothing)
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/widgets/WidgetBody.qml"), "utf8");
    for (const t of Object.keys(W.TYPES)) assert.match(src, new RegExp("\\b" + t + ": \\w+C\\b"), t + " has a view");
});

// 6.117.1: gauge and table looks
test("lookOf: an unknown look falls back to the widget's layout; gauge and table are known", () => {
    assert.equal(W.lookOf({ layout: "bars", looks: { cpu: "gauge" } }, "cpu"), "gauge");
    assert.equal(W.lookOf({ layout: "bars", looks: { cpu: "table" } }, "cpu"), "table");
    assert.equal(W.lookOf({ layout: "bars", looks: { cpu: "dial9" } }, "cpu"), "bars");
    assert.equal(W.lookOf({ layout: "weird" }, "cpu"), "rings");
    assert.ok(W.LOOKS.includes("gauge") && W.LOOKS.includes("table"));
});
test("rowGrows: a gauge grows like a ring; a table line keeps its height", () => {
    assert.equal(W.rowGrows(["cpu"], { looks: { cpu: "gauge" }, layout: "bars" }), true);
    assert.equal(W.rowGrows(["cpu", "ram"], { layout: "table" }), false);
});
test("gaugeAngle: 0 at the arc's start, 1 at its end, clamped", () => {
    assert.equal(W.gaugeAngle(0), W.GAUGE.start);
    assert.equal(W.gaugeAngle(1), W.GAUGE.start + W.GAUGE.sweep);
    assert.equal(W.gaugeAngle(0.5), W.GAUGE.start + W.GAUGE.sweep / 2);
    assert.equal(W.gaugeAngle(-3), W.GAUGE.start);
    assert.equal(W.gaugeAngle(7), W.GAUGE.start + W.GAUGE.sweep);
    assert.equal(W.gaugeAngle(NaN), W.GAUGE.start);
});

// 6.117.2: the graph look
test("graph look: known, and it grows with the box like a ring", () => {
    assert.equal(W.lookOf({ layout: "bars", looks: { ram: "graph" } }, "ram"), "graph");
    assert.equal(W.rowGrows(["ram"], { looks: { ram: "graph" }, layout: "text" }), true);
});
