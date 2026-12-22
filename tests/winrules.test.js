const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../lib/winrules.js");

const SAMPLE = `
window-rule {
    geometry-corner-radius 20
    clip-to-geometry true
}
window-rule {
    background-effect {
      blur true
      xray false
    }
}
// Floating settings window.
window-rule {
    match app-id="steam"
    exclude title=r#"^[Ss]team$"#
    open-floating true
}
window-rule {
   match app-id="steam" title=r#"^notificationtoasts_\\d+_desktop$"#
   default-floating-position x=10 y=10 relative-to="bottom-right"
   open-focused false
}
layer-rule {
    match namespace="^old-wallpaper"
    place-within-backdrop true
}
window-rule {
    match app-id=r#"^steam_proton$"#
    open-floating true
    border { off; }
    default-column-width { fixed 1080; }
    opacity 1.0
}
window-rule {
    match app-id=r#"^steam_proton$"#
    shadow { off; }
    min-width 400
}
`;

test("parse: matches, excludes, typed properties; layer rules kept as they are", () => {
  const m = R.parse(SAMPLE);
  assert.equal(m.rules.length, 6);
  assert.deepEqual(m.rules[0].set, { "geometry-corner-radius": 20, "clip-to-geometry": true });
  assert.deepEqual(m.rules[1].set["background-effect"], { blur: true, xray: false });
  assert.deepEqual(m.rules[2].match, [{ "app-id": "steam" }]);
  assert.deepEqual(m.rules[2].exclude, [{ title: "^[Ss]team$" }]);
  assert.deepEqual(m.rules[3].set["default-floating-position"], { x: 10, y: 10, "relative-to": "bottom-right" });
  assert.equal(m.rules[3].set["open-focused"], false);
  assert.deepEqual(m.rules[4].set.border, { off: true });
  assert.deepEqual(m.rules[4].set["default-column-width"], { fixed: 1080 });
  assert.equal(m.rules[2].note, "Floating settings window.");
  assert.match(m.other, /layer-rule \{[\s\S]*place-within-backdrop true/);
});

test("merge: rules with the same conditions become one (later values win)", () => {
  const m = R.merge(R.parse(SAMPLE));
  assert.equal(m.rules.length, 4);
  const proton = m.rules.find(r => r.match[0] && r.match[0]["app-id"] === "^steam_proton$");
  assert.deepEqual(Object.keys(proton.set).sort(), ["border", "default-column-width", "min-width", "opacity", "open-floating", "shadow"]);
  const global = m.rules.find(r => !r.match.length && !r.exclude.length);
  assert.deepEqual(Object.keys(global.set).sort(), ["background-effect", "clip-to-geometry", "geometry-corner-radius"]);
});

test("apps: rules grouped by app (an app-id regex shown as a plain id); global rules under '*'", () => {
  const g = R.apps(R.merge(R.parse(SAMPLE)));
  assert.deepEqual(g.map(a => a.key), ["*", "steam", "steam_proton"]);
  assert.equal(g.find(a => a.key === "steam").rules.length, 2);
  assert.equal(R.plainId("^steam_proton$"), "steam_proton");
  assert.equal(R.plainId("^org\\.gnome\\.Nautilus$"), "org.gnome.Nautilus");
});

test("serialize: what it writes parses back to the same model, and niri syntax is right", () => {
  const m = R.merge(R.parse(SAMPLE));
  const text = R.serialize(m);
  assert.deepEqual(R.parse(text).rules.map(r => r.set), m.rules.map(r => r.set));
  assert.match(text, /match app-id="\^steam_proton\$"/);
  assert.match(text, /title=r#"\^notificationtoasts_\\d\+_desktop\$"#/);
  assert.match(text, /default-column-width \{ fixed 1080; \}/);
  assert.match(text, /border \{ off; \}/);
  assert.match(text, /default-floating-position x=10 y=10 relative-to="bottom-right"/);
  assert.match(text, /background-effect \{\n\s+blur true\n\s+xray false\n\s+\}/);
  assert.match(text, /layer-rule \{/);
});

test("setProp / removeProp / addApp edit the model; unknown properties survive a round trip", () => {
  let m = R.merge(R.parse(SAMPLE + "\nwindow-rule {\n    match app-id=\"kitty\"\n    future-prop 3 \"x\"\n}\n"));
  const kitty = m.rules.findIndex(r => r.match[0] && r.match[0]["app-id"] === "kitty");
  assert.match(R.serialize(m), /future-prop 3 "x"/);
  m = R.setProp(m, kitty, "opacity", 0.9);
  assert.equal(m.rules[kitty].set.opacity, 0.9);
  m = R.removeProp(m, kitty, "opacity");
  assert.equal(m.rules[kitty].set.opacity, undefined);
  m = R.addApp(m, "firefox");
  assert.deepEqual(m.rules[m.rules.length - 1].match, [{ "app-id": "^firefox$" }]);
  assert.ok(R.SCHEMA.length >= 25);
  for (const p of R.SCHEMA) assert.ok(p.key && p.label && p.desc && p.kind, p.key);
});

test("serialize: niri's float properties keep a decimal point (opacity 1.0, not 1)", () => {
  const t = R.serialize({ rules: [{ match: [], exclude: [], set: { opacity: 1, "scroll-factor": 2, "geometry-corner-radius": 0 }, extra: [], note: "" }], other: "" });
  assert.match(t, /opacity 1\.0\n/);
  assert.match(t, /scroll-factor 2\.0\n/);
});

test("the file's own header comment is not taken as the first rule's note (round trips stay clean)", () => {
  const once = R.serialize(R.merge(R.parse(SAMPLE)));
  const m = R.parse(once);
  assert.equal(m.rules[0].note, "");
  assert.equal(R.serialize(R.merge(m)), once);
});

test("review: proportions and float props are written as floats, rounded", () => {
  const R = require("../lib/winrules.js");
  const m = R.parse('window-rule {\n    match app-id="^kitty$"\n    default-column-width { proportion 1.0; }\n}\n');
  let t = R.serialize(m);
  assert.match(t, /proportion 1\.0/);
  t = R.serialize(R.setProp(m, 0, "scroll-factor", 0.1 * 3));
  assert.match(t, /scroll-factor 0\.3\n/);
});

test("review: nothing of the user's rules is dropped — gradients, draw-behind-window, other effects, 4-corner radius, slashdash rules, comments", () => {
  const R = require("../lib/winrules.js");
  const src = `// rules
window-rule {
    match app-id="^kitty$"
    // keep this note
    border {
        width 2
        active-gradient from="#f00" to="#0f0" angle=45
    }
    shadow {
        on
        draw-behind-window true
    }
    background-effect {
        blur true
        noise 0.1
    }
    geometry-corner-radius 12 12 0 0 // top only
}
/-window-rule {
    match app-id="^off$"
    opacity 0.5
}
/* block comment */
// trailing comment
`;
  const t = R.serialize(R.merge(R.parse(src)));
  for (const want of ["active-gradient from=\"#f00\" to=\"#0f0\" angle=45", "draw-behind-window true", "noise 0.1", "geometry-corner-radius 12 12 0 0", "/-window-rule", "^off$", "/* block comment */", "// trailing comment", "// keep this note", "// top only"])
    assert.ok(t.includes(want), want);
  assert.equal(R.serialize(R.merge(R.parse(t))), t);
});

test("review: a regex group gets new rules with its own match; app-ids with regex characters round-trip to their group", () => {
  const R = require("../lib/winrules.js");
  assert.equal(R.appRegex("a+b"), "^a\\+b$");
  assert.equal(R.plainId(R.appRegex("org.gnome.Nautilus")), "org.gnome.Nautilus");
  const m = R.addApp({ rules: [], other: "" }, "a+b");
  const key = R.apps(m)[0].key;
  assert.equal(R.keyOf("a+b"), key);
});

test("review: merge doesn't move a property past a rule in between that sets it", () => {
  const R = require("../lib/winrules.js");
  const src = `window-rule {\n    match app-id="^kitty$"\n    opacity 0.9\n}\nwindow-rule {\n    opacity 1.0\n}\nwindow-rule {\n    match app-id="^kitty$"\n    opacity 0.8\n}\n`;
  assert.equal(R.merge(R.parse(src)).rules.length, 3);
  const src2 = `window-rule {\n    match app-id="^kitty$"\n    opacity 0.9\n}\nwindow-rule {\n    match app-id="^kitty$"\n    open-floating true\n}\n`;
  assert.equal(R.merge(R.parse(src2)).rules.length, 1);
});

test("review: apps with their own corner radius / clip rule are excluded from the shell's every-window radius rule", () => {
  const R = require("../lib/winrules.js"), N = require("../lib/niriconf.js");
  const m = R.parse(`window-rule {\n    match app-id=r#"^steam_app_\\d+$"#\n    geometry-corner-radius 0\n}\nwindow-rule {\n    match app-id="^kitty$" title="^x$"\n    clip-to-geometry false\n}\nwindow-rule {\n    geometry-corner-radius 4\n}\nwindow-rule {\n    match app-id="^foo$"\n    opacity 0.9\n}\n`);
  const ex = R.shapeExcludes(m);
  assert.deepEqual(ex, ['app-id=r#"^steam_app_\\d+$"#', 'app-id="^kitty$" title="^x$"']);
  const t = N.layoutKdl({ radius: 12, radiusExclude: ex });
  assert.match(t, /window-rule \{\n {4}exclude app-id=r#"\^steam_app_\\d\+\$"#\n {4}exclude app-id="\^kitty\$" title="\^x\$"\n {4}geometry-corner-radius 12/);
});

test("review: setConds / addRule / removeRule edit a copy and keep the other rules' indexes right", () => {
  const R = require("../lib/winrules.js");
  const m0 = R.parse('window-rule {\n    match app-id="^a$"\n    opacity 0.9\n}\nwindow-rule {\n    match app-id="^b$"\n    opacity 0.8\n}\n');
  const m1 = R.addRule(m0, [{ "app-id": "^c$" }]);
  assert.equal(m0.rules.length, 2); assert.equal(m1.rules.length, 3);
  const m2 = R.removeRule(m1, 0);
  assert.deepEqual(m2.rules.map(r => r.match[0]["app-id"]), ["^b$", "^c$"]);
  assert.equal(m2.rules[0].set.opacity, 0.8);
  const m3 = R.setConds(m2, 1, [{ "app-id": "^c$", title: "^x$" }], [{ "is-floating": true }]);
  assert.match(R.serialize(m3), /match app-id="\^c\$" title="\^x\$"\n {4}exclude is-floating=true/);
});

test("edge: defaultOf scalar properties and unknown keys", () => {
    assert.equal(R.defaultOf("open-floating"), true);
    assert.equal(R.defaultOf("opacity"), 0.9);
    assert.equal(R.defaultOf("scroll-factor"), 1);
    assert.equal(R.defaultOf("geometry-corner-radius"), 12);
    assert.equal(R.defaultOf("min-width"), 400);
    assert.equal(R.defaultOf("open-on-output"), "");
    assert.equal(R.defaultOf("default-column-display"), "normal");
    assert.equal(R.defaultOf("unknown"), true);
});

test("edge: defaultOf structured properties", () => {
    assert.deepEqual(R.defaultOf("default-column-width"), { proportion: 0.5 });
    assert.deepEqual(R.defaultOf("default-floating-position"), { x: 32, y: 32, "relative-to": "top-left" });
    assert.deepEqual(R.defaultOf("border"), { on: true, width: 2 });
    assert.deepEqual(R.defaultOf("shadow"), { on: true, softness: 30, spread: 5 });
    assert.deepEqual(R.defaultOf("background-effect"), { blur: true, xray: false });
});

test("conditions: states can be set, cleared and added to match / exclude, and survive a round trip (6.167.5)", () => {
    const K = require("../lib/kdl.js");
    const m = R.parse('window-rule {\n    match app-id="steam"\n    opacity 0.9\n}\n', K.parse), r = m.rules[0];
    let c = R.putCond(r, "match", 0, R.withCond(r.match[0], "is-floating", false));
    c = R.putCond(c, "exclude", -1, { title: "^A$", "is-focused": true });
    const back = R.parse(R.serialize(R.setConds(m, 0, c.match, c.exclude)), K.parse).rules[0];
    assert.deepEqual(back.match, [{ "app-id": "steam", "is-floating": false }]);
    assert.deepEqual(back.exclude, [{ title: "^A$", "is-focused": true }]);
    assert.deepEqual(R.putCond(c, "exclude", 0, null).exclude, []);
    assert.deepEqual(R.putCond(c, "exclude", 0, {}).exclude, []);
    assert.deepEqual(R.putCond(r, "exclude", -1, {}).exclude, []);
    assert.deepEqual(r.match, [{ "app-id": "steam" }]);
    assert.deepEqual(R.withCond({ title: "a", "is-floating": true }, "is-floating", undefined), { title: "a" });
    assert.equal(R.condParts({ "is-floating": true, "app-id": "x" })[0].label, "Đang nổi");
});

test("the names of the window states are translated (6.167.5)", () => {
    const { DICT } = require("../lib/i18n.js");
    for (const s of R.STATES) assert.ok(DICT[s.label], s.label);
});

test("patternOk: a broken regular expression is caught before niri sees it (6.167.5)", () => {
    for (const t of ["^firefox$", "", "a|b", "^org\\.gnome\\..*"]) assert.equal(R.patternOk(t), true, t);
    for (const t of ["(", "[a", "*x"]) assert.equal(R.patternOk(t), false, t);
});

test("rules written with semicolons round-trip into something niri accepts (audit 12 R1#15)", () => {
    const K = require("../lib/kdl.js"), { spawnSync } = require("node:child_process"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const inputs = ['window-rule { match app-id="A"; }\n', 'window-rule {\n    match app-id="A";\n    opacity 0.9; // see-through\n}\nlayer-rule { match namespace="x"; };\n', 'window-rule { match app-id="A"; open-floating true; shadow { on; }; };\n'];
    for (const t of inputs) {
        const m = R.merge(R.parse(t, K.parse)), out = R.serialize(R.setConds(m, 0, [{ "app-id": "A", title: "x" }], []));
        assert.doesNotMatch(out, /^\s*;/m, out);
        assert.deepEqual(R.parse(out, K.parse).rules[0].match, [{ "app-id": "A", title: "x" }]);
        if (/see-through/.test(t)) assert.match(out, /\/\/ see-through/);
        const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "hd-rules-")), "r.kdl");
        fs.writeFileSync(f, out);
        const v = spawnSync("niri", ["validate", "-c", f], { encoding: "utf8" });
        fs.rmSync(path.dirname(f), { recursive: true });
        if (!v.error) assert.equal(v.status, 0, out + v.stderr);
    }
});

test("patternOk accepts the Rust-only syntax niri takes (audit 12 R1#15)", () => {
    for (const t of ["(?i)settings", "(?i:Set)tings", "(?P<app>steam)", "\\Afoo\\z", "(?x) a b"]) assert.equal(R.patternOk(t), true, t);
    for (const t of ["(?i)(", "(?P<app>", "*x"]) assert.equal(R.patternOk(t), false, t);
});

test("edits are replayed on a file that changed meanwhile: other rules stay, a rule changed elsewhere is a conflict (audit 12 R1#8)", () => {
    const K = require("../lib/kdl.js"), load = t => R.merge(R.parse(t, K.parse));
    const A = 'window-rule {\n    match app-id="A"\n    opacity 0.9\n}\n', B = 'window-rule {\n    match app-id="B"\n    open-floating true\n}\n';
    let m = load(A);
    const steps = [];
    for (const op of [{ do: "set", i: 0, key: "opacity", value: 0.5 }, { do: "conds", i: 0, match: [{ "app-id": "A", title: "x" }], exclude: [] }, { do: "app", id: "C" }]) { steps.push(R.step(m, op)); m = R.change(m, op); }
    const out = R.replay(load(B + A), steps);
    assert.deepEqual(out.rules.map(r => r.match[0]["app-id"]), ["B", "A", m.rules[1].match[0]["app-id"]]);
    assert.deepEqual([out.rules[1].set.opacity, out.rules[1].match[0].title], [0.5, "x"]);
    assert.equal(R.replay(load(A.replace("0.9", "0.7")), steps), null);
    assert.deepEqual(R.replay(load(A), [R.step(load(A), { do: "remove", i: 0 })]).rules, []);
});

test("pages that write a whole niri file compare it with what they read first (audit 12 R1#8)", () => {
    const fs = require("node:fs"), path = require("node:path");
    for (const f of ["WindowRulesPage", "AnimationsPage"]) assert.doesNotMatch(fs.readFileSync(path.join(__dirname, "../modules/settings/pages", f + ".qml"), "utf8"), /NiriCfg\.edit\([^,]+, \(\) =>/, f);
});
