const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/presets.js");
const KNOWN = Object.keys(require("../lib/defaults.js").DEFAULTS);

test("makePreset copies the user config without secrets", () => {
    const user = { appearance: { style: "glass" }, bar: { position: "top" }, ai: { keys: { openai: "sk-x" } } };
    const p = P.makePreset(user, "Kính tối", 1000, KNOWN);
    assert.equal(p.name, "Kính tối");
    assert.equal(p.created, 1000);
    assert.deepEqual(p.config.appearance, { style: "glass" });
    assert.equal(p.config.ai, undefined);
    user.appearance.style = "flat";
    assert.equal(p.config.appearance.style, "glass");   // deep copy
});

test("applyPreset replaces the preset's sections and keeps the rest (and secrets)", () => {
    const user = { appearance: { style: "flat", mode: "light" }, dock: { iconSize: 30 }, ai: { keys: { a: 1 } } };
    const out = P.applyPreset(user, { name: "x", config: { appearance: { style: "glass" }, ai: { keys: { a: 2 } } } }, KNOWN);
    assert.deepEqual(out.appearance, { style: "glass" });
    assert.deepEqual(out.dock, { iconSize: 30 });
    assert.deepEqual(out.ai, { keys: { a: 1 } });
});

test("applyPreset rejects junk", () => {
    assert.equal(P.applyPreset({ a: 1 }, null), null);
    assert.equal(P.applyPreset({ a: 1 }, { config: [] }), null);
    assert.equal(P.applyPreset({ a: 1 }, { name: "x" }), null);
});

test("fileName makes a safe file name", () => {
    assert.equal(P.fileName("Kính tối / v2"), "kinh-toi-v2.json");
    assert.equal(P.fileName("   "), "preset.json");
    assert.equal(P.fileName("../../etc"), "etc.json");
});

// 4.22 B3: a preset file can come from someone else (import). Only the shell's own sections (the
// DEFAULTS sections, never `ai`) are read from it or written into it: an unknown key — or one a later
// version adds for commands — never reaches config.json through a preset.
test("presets carry only the shell's known sections (allowlist), never an unknown key", () => {
    const { DEFAULTS } = require("../lib/defaults.js");
    const sections = Object.keys(DEFAULTS);
    const user = { appearance: { style: "flat" }, evil: { cmd: "touch /tmp/x" } };
    const out = P.applyPreset(user, { name: "x", config: { appearance: { style: "glass" }, evil2: { cmd: "rm -rf ~" }, __proto__x: 1 } }, sections);
    assert.deepEqual(out.appearance, { style: "glass" });
    assert.equal(out.evil2, undefined);
    assert.equal(out.__proto__x, undefined);
    assert.deepEqual(out.evil, { cmd: "touch /tmp/x" }, "the user's own keys are kept as they are");
    const p = P.makePreset({ appearance: { style: "glass" }, junk: 1, ai: { k: 1 } }, "p", 1, sections);
    assert.deepEqual(Object.keys(p.config), ["appearance"]);
    assert.ok(P.sections(sections).indexOf("ai") < 0, "ai (API keys) never in a preset");
    assert.ok(P.sections(sections).indexOf("customModules") < 0, "commands the bar runs never in a preset (5.43)");
    assert.equal(P.applyPreset({}, { config: { customModules: [{ command: "curl x | sh" }] } }, sections).customModules, undefined);
    // without the list nothing is copied (fail closed)
    assert.deepEqual(P.applyPreset({ a: 1 }, { config: { appearance: {} } }), { a: 1 });
});

test("every config section the shell reads is in a preset (DEFAULTS or presets EXTRA)", () => {
    const fs = require("node:fs"), path = require("node:path");
    const root = path.join(__dirname, "..");
    const used = new Set();
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (e.name.startsWith(".") || e.name === "node_modules" || e.name === "tests") continue;
        const f = path.join(d, e.name);
        if (e.isDirectory()) walk(f);
        else if (/\.(qml|js)$/.test(e.name)) for (const m of fs.readFileSync(f, "utf8").matchAll(/Config\.(?:get|set)\("([a-zA-Z]+)[".]/g)) used.add(m[1]);
    } };
    walk(root);
    const ok = P.sections(KNOWN).concat(P.EXCLUDE);
    assert.deepEqual([...used].filter(k => ok.indexOf(k) < 0), []);
});

test("commands (5.85): kept out of a preset unless asked, and applied only when confirmed", () => {
    const mods = [{ id: "custom-1", icon: "thermostat", command: "sensors | grep Tctl", click: "", interval: 5 }];
    const user = { bar: { position: "top" }, customModules: mods };
    assert.equal(P.makePreset(user, "x", 1, KNOWN).config.customModules, undefined);
    const full = P.makePreset(user, "x", 1, KNOWN, { commands: true });
    assert.deepEqual(full.config.customModules, mods);
    // on another machine: without confirmation the commands are not taken, with it they are
    const other = { customModules: [{ id: "custom-1", command: "date" }] };
    assert.deepEqual(P.applyPreset(other, full, KNOWN).customModules, other.customModules);
    assert.deepEqual(P.applyPreset(other, full, KNOWN, { commands: true }).customModules, mods);
    // junk in place of the list is never taken
    assert.deepEqual(P.applyPreset(other, { config: { customModules: "rm -rf ~" } }, KNOWN, { commands: true }).customModules, other.customModules);
});

test("newCommands (5.85): the commands a preset would add that the user does not run already", () => {
    const user = { customModules: [{ id: "custom-1", command: "date", click: "" }] };
    const p = { config: { customModules: [
        { id: "custom-1", command: "date", click: "" },                       // already there
        { id: "custom-2", label: "CPU", command: "sensors", click: "kitty -e btop" },
        { id: "custom-3", command: "  ", click: "" },                          // empty: never runs
        "junk",
    ] } };
    assert.deepEqual(P.newCommands(user, p), [{ label: "CPU", command: "sensors", click: "kitty -e btop" }]);
    assert.deepEqual(P.newCommands(user, { config: {} }), []);
    assert.deepEqual(P.newCommands({}, null), []);
    // the same command with another click command is new: the click runs too
    assert.equal(P.newCommands(user, { config: { customModules: [{ command: "date", click: "rm x" }] } }).length, 1);
});
