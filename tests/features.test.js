// 3.4 of the community review: the shell's big optional parts can be turned off whole (lib/features.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const F = require("../lib/features.js");
const { DEFAULTS } = require("../lib/defaults.js");
const { DICT } = require("../lib/i18n.js");
const root = path.join(__dirname, "..");

test("features: on unless set false; a config without the key (older) keeps everything on", () => {
    assert.equal(F.on(undefined, "ai"), true);
    assert.equal(F.on({}, "ai"), true);
    assert.equal(F.on({ ai: false }, "ai"), false);
    assert.equal(F.on({ ai: false }, "dashboard"), true);
    assert.equal(F.on({ ai: "no" }, "ai"), true, "only false turns it off");
});

test("features: a panel of a feature turned off never opens; the media drawer is the dashboard's; other panels always open", () => {
    assert.equal(F.panelOn({ dashboard: false }, "dashboard"), false);
    assert.equal(F.panelOn({ dashboard: false }, "media"), false);
    assert.equal(F.panelOn({ ai: false }, "ai"), false);
    assert.equal(F.panelOn({ ai: false }, "launcher"), true);
    assert.equal(F.panelOn({}, "ai"), true);
});

test("features: each one is on by default, labelled in three languages, and wired: created through a LazyLoader bound to it, its panel guarded", () => {
    const shell = fs.readFileSync(path.join(root, "shell.qml"), "utf8");
    const state = fs.readFileSync(path.join(root, "services/ShellState.qml"), "utf8");
    const types = { ai: "AiPanel", dashboard: "Dashboard", quickactions: "QuickActions", cheatsheet: "Cheatsheet" };
    for (const f of F.FEATURES) {
        assert.equal(DEFAULTS.features[f.id], true, f.id);
        for (const s of [f.label, f.desc]) assert.ok(DICT[s] && DICT[s][0] && DICT[s][1], "en/zh: " + s);
        const t = types[f.id];
        assert.ok(t, "a type for " + f.id);
        assert.match(shell, new RegExp(`LazyLoader \\{ active: Features\\.on\\(Config\\.get\\("features", \\{\\}\\), "${f.id}"\\); ${t} \\{\\} \\}`), f.id);
        assert.doesNotMatch(shell, new RegExp(`^\\s+${t} \\{\\}`, "m"), t + " created only through its loader");
    }
    assert.match(state, /function toggle\(name: string, screenName: string\): void \{\n\s+if \(!Features\.panelOn\(Config\.get\("features", \{\}\), name\)\) return;/);
    assert.match(state, /function openDashboard\(tab: int\): void \{\n\s+if \(!Features\.panelOn\(Config\.get\("features", \{\}\), "dashboard"\)\) return;/);
});
