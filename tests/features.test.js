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

test("AI turned off: no way in reaches the provider (audit 5 R4#1)", () => {
    const fs = require("node:fs"), path = require("node:path");
    const src = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    const ai = src("services/Ai.qml");
    assert.match(ai, /readonly property bool enabled: F\.on\(Config\.get\("features", \(\{\}\)\), "ai"\)/);
    assert.match(ai, /function send\(text: string, files0: var, opts: var\): void \{\n\s+text = text\.trim\(\);\n\s+if \(!text \|\| streaming \|\| !enabled\) return;/);
    assert.match(ai, /function translate\(text: string, to: string\): void \{\n\s+if \(!enabled \|\|/);
    assert.match(src("shell.qml"), /function aiAsk\(text: string\): string \{\n\s+if \(!Ai\.enabled\) return "off";/);
    assert.match(src("services/Voice.qml"), /function start\(\): void \{\n\s+if \(!Ai\.enabled\) return;/);
    assert.match(src("modules/launcher/Launcher.qml"), /if \(mode === "translate"\) \{[\s\S]{0,200}if \(!Ai\.enabled\)/);
});

test("send waits for the provider's model list when it was never fetched (audit 5 R4#2)", () => {
    const fs = require("node:fs"), path = require("node:path");
    const ai = fs.readFileSync(path.join(__dirname, "..", "services/Ai.qml"), "utf8");
    assert.match(ai, /if \(!cli && models\[provider\] === undefined && usableProviders\.indexOf\(provider\) >= 0\) \{\n\s+afterModels = \{ text, files0, opts \};\n\s+fetchModels\(\);\n\s+return;/);
    assert.match(ai, /if \(root\.afterModels && modelsProc\.provider === root\.provider\)/);
});
