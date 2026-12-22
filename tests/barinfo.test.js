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

test("bar/dock transient drawers bind PanelWindow per screen via Variants (never reassign screen)", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    for (const rel of ["modules/bar/BarWindows.qml", "modules/dock/DockWindows.qml", "modules/bar/BarInfoDrawer.qml", "modules/bar/WinMenu.qml"]) {
        const src = fs.readFileSync(path.join(__dirname, "..", rel), "utf8");
        assert.match(src, /Variants\s*\{[\s\S]*model:\s*Quickshell\.screens/, rel);
        assert.match(src, /screen:\s*modelData\b/, rel);
    }
});

test("every PanelWindow whose screen follows Niri.focusedOutput latches it while visible", () => {
    const fs = require("node:fs"), path = require("node:path"), root = path.join(__dirname, ".."), bad = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (p.endsWith(".qml")) {
            const src = fs.readFileSync(p, "utf8");
            for (const m of src.matchAll(/^\s*screen:\s*(.+)$/gm)) {
                if (!/focusedOutput|followOutput|pinnedOutput/.test(m[1])) continue;
                if (!/pinnedOutput/.test(m[1]) || !/(onVisibleChanged|Component\.onCompleted):[^\n]*pinnedOutput\s*=/.test(src)) bad.push(path.relative(root, p));
            }
        }
    } };
    walk(path.join(root, "modules"));
    assert.deepEqual(bad.sort(), []);
});

test("a window that follows a menu's screen goes through ScreenLatch, hidden while its screen changes", () => {
    const fs = require("node:fs"), path = require("node:path"), root = path.join(__dirname, ".."), bad = [], latched = [];
    for (const f of fs.readdirSync(path.join(root, "modules"), { recursive: true }).filter(f => f.endsWith(".qml"))) {
        const src = fs.readFileSync(path.join(root, "modules", f), "utf8");
        if (/^\s*screen:.*ShellState\.(panel|tray)Screen/m.test(src)) bad.push(f);
        if (!/ScreenLatch \{/.test(src)) continue;
        latched.push(f);
        assert.match(src, /^\s*visible: latch\.ready && \(open \|\| card\.shown\)$/m, f);
        assert.match(src, /^\s*screen: latch\.screen$/m, f);
    }
    assert.deepEqual(bad.sort(), []);
    assert.equal(latched.length, 7);
});

test("a topic row of the notification history has no item: its text falls back to empty", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/syspanel/NotificationHistory.qml"), "utf8");
    assert.doesNotMatch(src, /item\.modelData\.body\.replace/);
    assert.match(src, /item\.modelData\.summary \|\| item\.modelData\.appName \|\| ""/);
});
