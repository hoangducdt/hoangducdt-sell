const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../lib/barinfo.js");

test("split: first line is the title, the rest the body", () => {
    assert.deepEqual(B.split("Unit lỗi:\n a.service \n\nb.service"), { title: "Unit lỗi:", body: "a.service\nb.service" });
    assert.deepEqual(B.split("one line"), { title: "one line", body: "" });
    assert.deepEqual(B.split(""), { title: "", body: "" });
    assert.deepEqual(B.split(undefined), { title: "", body: "" });
});

test("rows: cleaned, progress clamped, unknown level is ok", () => {
    assert.deepEqual(B.rows([{ label: "5 giờ", value: "79 %", progress: 0.79, level: "warn" }, null, {}, { label: "x", progress: 3, level: "bad" }]), [
        { label: "5 giờ", value: "79 %", progress: 0.79, level: "warn", note: "", list: false },
        { label: "x", value: "", progress: 1, level: "ok", note: "", list: false },
    ]);
    assert.equal(B.rows([{ label: "a.txt", list: 1 }])[0].list, true, "a row of the fixed list (listSlots)");
    assert.equal(B.rows([{ label: "a" }])[0].progress, -1);
    assert.equal(B.rows([{ label: "a", progress: -0.5 }])[0].progress, -1);
    assert.deepEqual(B.rows("nope"), []);
});

test("hasContent", () => {
    assert.equal(B.hasContent("", " ", []), false);
    assert.equal(B.hasContent("", "", [{ label: "a" }]), true);
    assert.equal(B.hasContent("t", "", null), true);
});

// Qt 6.12 Wayland segfaults in QWaylandWindow::calculateScreenFromSurfaceEvents when a visible
// PanelWindow reassigns its `screen` (e.g. req becomes null while the close animation is running).
// Keep one PanelWindow per screen via Variants { model: Quickshell.screens }.
test("bar/dock transient drawers bind PanelWindow per screen via Variants (never reassign screen)", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    for (const rel of ["modules/bar/BarWindows.qml", "modules/dock/DockWindows.qml", "modules/bar/BarInfoDrawer.qml", "modules/bar/WinMenu.qml"]) {
        const src = fs.readFileSync(path.join(__dirname, "..", rel), "utf8");
        assert.match(src, /Variants\s*\{[\s\S]*model:\s*Quickshell\.screens/, rel);
        assert.match(src, /screen:\s*modelData\b/, rel);
    }
});
