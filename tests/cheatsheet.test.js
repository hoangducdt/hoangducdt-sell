const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../lib/binds.js");

const SELL = `binds {
    Mod+Space { spawn "qs" "-c" "hoangducdt" "ipc" "call" "launcher" "toggle"; }
    Mod+V     { spawn "qs" "-c" "hoangducdt" "ipc" "call" "clipboard" "toggle"; }
    Mod+Slash { spawn "qs" "-c" "hoangducdt" "ipc" "call" "shell" "toggle" "cheatsheet"; }
}`;
const USER = `binds {
    Mod+V { spawn "cliphist-menu"; }
    Mod+Q { close-window; }
    Mod+1 { focus-workspace 1; }
    Mod+Shift+Left { move-column-to-monitor-left; }
    Mod+Left { focus-column-left; }
    Mod+T hotkey-overlay-title="Terminal" { spawn "kitty"; }
    Mod+E { spawn "nautilus"; }
    Mod+O { toggle-overview; }
    Mod+Ctrl+Space { spawn "qs" "-c" "hoangducdt" "ipc" "call" "launcher" "toggle"; }
}`;

test("groupOf sorts binds into shell / window / column / workspace / monitor / apps / other", () => {
    const g = b => B.groupOf(b);
    assert.equal(g({ action: "launcher toggle", body: "" }), "Shell");
    assert.equal(g({ action: "close-window", body: "close-window" }), "Cửa sổ");
    assert.equal(g({ action: "fullscreen-window", body: "fullscreen-window" }), "Cửa sổ");
    assert.equal(g({ action: "focus-column-left", body: "focus-column-left" }), "Cột cửa sổ");
    assert.equal(g({ action: "move-column-to-workspace 2", body: "move-column-to-workspace 2" }), "Workspace");
    assert.equal(g({ action: "move-column-to-monitor-left", body: "move-column-to-monitor-left" }), "Màn hình");
    assert.equal(g({ action: "spawn kitty", body: 'spawn "kitty"' }), "Ứng dụng");
    assert.equal(g({ action: "toggle-overview", body: "toggle-overview" }), "Khác");
    // media / brightness keys: their own group (after the rest) so the shell's Mod keys come first
    assert.equal(g({ key: "XF86AudioRaiseVolume", action: "audio up", body: "" }), "Phím đa phương tiện");
    assert.ok(B.GROUPS.indexOf("Phím đa phương tiện") > B.GROUPS.indexOf("Ứng dụng"));
});

test("sheetItems: shell binds actually applied + the user's own, grouped in a fixed order", () => {
    const shell = B.listBinds(SELL);
    const user = B.listBinds(USER);
    const items = B.sheetItems(shell, ["Mod+Space", "Mod+Slash"], user);
    const keys = items.map(i => i.key);
    // Mod+V of the shell was skipped (the user's own Mod+V wins) → only the user's
    assert.equal(keys.filter(k => k === "Mod+V").length, 1);
    assert.equal(items.find(i => i.key === "Mod+V").group, "Ứng dụng");
    // the user's bind that calls the shell itself shows once, in Shell
    assert.equal(items.find(i => i.key === "Mod+Ctrl+Space").group, "Shell");
    // groups follow GROUPS order
    const order = items.map(i => B.GROUPS.indexOf(i.group));
    assert.deepEqual(order, order.slice().sort((a, b) => a - b));
    assert.equal(items[0].group, "Shell");
});

test("sheetItems: text is the Vietnamese description (+arg), a title as written, or the program run", () => {
    const items = B.sheetItems([], [], B.listBinds(USER));
    const by = k => items.find(i => i.key === k);
    assert.equal(by("Mod+Q").text, "Đóng cửa sổ");
    assert.equal(by("Mod+1").text, "Đến workspace %1");
    assert.equal(by("Mod+1").arg, "1");
    assert.equal(by("Mod+T").text, "Terminal");
    assert.equal(by("Mod+T").own, true);
    assert.equal(by("Mod+E").text, "");
    assert.equal(by("Mod+E").command, "nautilus");
});

test("filterSheet: every word must match key, text or group; case and diacritics ignored", () => {
    const items = [
        { key: "Mod+Q", label: "Đóng cửa sổ", groupLabel: "Cửa sổ" },
        { key: "Mod+1", label: "Đến workspace 1", groupLabel: "Workspace" },
        { key: "Mod+Space", label: "Mở/đóng launcher", groupLabel: "Shell" }
    ];
    assert.deepEqual(B.filterSheet(items, "").map(i => i.key), ["Mod+Q", "Mod+1", "Mod+Space"]);
    assert.deepEqual(B.filterSheet(items, "dong").map(i => i.key), ["Mod+Q", "Mod+Space"]);
    assert.deepEqual(B.filterSheet(items, "cua so").map(i => i.key), ["Mod+Q"]);
    assert.deepEqual(B.filterSheet(items, "mod+q").map(i => i.key), ["Mod+Q"]);
    assert.deepEqual(B.filterSheet(items, "launcher").map(i => i.key), ["Mod+Space"]);
    assert.deepEqual(B.filterSheet(items, "workspace 1").map(i => i.key), ["Mod+1"]);
    assert.deepEqual(B.filterSheet(items, "zzz"), []);
});

test("the cheatsheet has its own description and a key in sell.kdl", () => {
    assert.ok(B.SHELL["shell toggle cheatsheet"]);
    const sell = require("node:fs").readFileSync(__dirname + "/../niri/sell.kdl", "utf8");
    assert.ok(B.listBinds(sell).some(b => b.action === "shell toggle cheatsheet"));
});
