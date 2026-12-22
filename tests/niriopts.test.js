const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("../lib/niriopts.js");
const K = require("../lib/kdl.js");

const LAYOUT = `layout {
    gaps 16 // Gap between windows
    background-color "transparent" // wallpaper shows through

    preset-column-widths {
        proportion 0.33333
        fixed 1200
    }

    struts {}
}
`;
const MISC = `prefer-no-csd
screenshot-path null

environment {
    QT_QPA_PLATFORM "wayland"
    // input method note
    XMODIFIERS "@im=fcitx"
    DISPLAY null
}

blur {
    passes 2        // more passes = stronger
    offset 3.0
}

hotkey-overlay {
   skip-at-startup
}
`;
const item = (schema, key) => schema.find(i => i.key === key);

test("read: values by kind from the user's file", () => {
  const l = O.read(LAYOUT, O.LAYOUT);
  assert.equal(l["layout.background-color"], "transparent");
  assert.deepEqual(l["layout.preset-column-widths"], [{ kind: "proportion", v: 0.33333 }, { kind: "fixed", v: 1200 }]);
  assert.equal(l["layout.struts.left"], undefined);
  assert.equal(l["layout.always-center-single-column"], false);
  const m = O.read(MISC, O.MISC);
  assert.equal(m["screenshot-path"], null);
  assert.deepEqual(m.environment, [["QT_QPA_PLATFORM", "wayland"], ["XMODIFIERS", "@im=fcitx"], ["DISPLAY", null]]);
  assert.equal(m["blur.passes"], 2);
  assert.equal(m["blur.offset"], 3);
  assert.equal(m["hotkey-overlay.skip-at-startup"], true);
  assert.equal(m["hotkey-overlay.hide-not-bound"], false);
});

test("write: in place — comments and other lines stay, floats keep a point", () => {
  let t = O.write(MISC, item(O.MISC, "blur.passes"), 4);
  assert.match(t, /passes 4 +\/\/ more passes = stronger/);
  t = O.write(t, item(O.MISC, "blur.noise"), 0.05);
  assert.match(t, /offset 3\.0\n\s+noise 0\.05\n\}/);
  t = O.write(t, item(O.MISC, "blur.saturation"), 1);
  assert.match(t, /saturation 1\.0/);
  t = O.write(t, item(O.MISC, "screenshot-path"), "~/Pictures/Screenshots/%Y-%m-%d.png");
  assert.match(t, /^screenshot-path "~\/Pictures\/Screenshots\/%Y-%m-%d\.png"$/m);
  t = O.write(t, item(O.MISC, "hotkey-overlay.skip-at-startup"), false);
  assert.doesNotMatch(t, /skip-at-startup/);
  assert.match(t, /\/\/ input method note/);
  t = O.write(t, item(O.MISC, "cursor.hide-when-typing"), true);
  assert.match(t, /cursor \{\n\s+hide-when-typing\n\}/);
  t = O.write(t, item(O.MISC, "overview.zoom"), 0.5);
  assert.match(t, /overview \{\n\s+zoom 0\.5\n\}/);
  assert.equal(O.read(t, O.MISC)["overview.zoom"], 0.5);
});

test("write: struts into an empty block, xy offset, colours, flags, widths list, removing", () => {
  let t = O.write(LAYOUT, item(O.LAYOUT, "layout.struts.top"), 40);
  assert.match(t, /struts \{\n\s+top 40\n\s+\}/);
  t = O.write(t, item(O.LAYOUT, "layout.shadow.on"), true);
  t = O.write(t, item(O.LAYOUT, "layout.shadow.offset"), { x: 0, y: 5 });
  assert.match(t, /shadow \{\n\s+on\n\s+offset x=0 y=5\n\s+\}/);
  t = O.write(t, item(O.LAYOUT, "layout.preset-column-widths"), [{ kind: "proportion", v: 0.5 }, { kind: "proportion", v: 1 }]);
  assert.match(t, /preset-column-widths \{\n\s+proportion 0\.5\n\s+proportion 1\.0\n\s+\}/);
  t = O.write(t, item(O.LAYOUT, "layout.background-color"), undefined);
  assert.doesNotMatch(t, /background-color/);
  assert.match(t, /gaps 16 \/\/ Gap between windows/);
  const v = O.read(t, O.LAYOUT);
  assert.equal(v["layout.struts.top"], 40);
  assert.deepEqual(v["layout.shadow.offset"], { x: 0, y: 5 });
});

test("environment: set, add, unset (null) and remove one variable, the rest untouched", () => {
  let t = O.envSet(MISC, "QT_QPA_PLATFORM", "wayland;xcb");
  assert.match(t, /QT_QPA_PLATFORM "wayland;xcb"/);
  t = O.envSet(t, "TERMINAL", "kitty");
  assert.match(t, /DISPLAY null\n\s+TERMINAL "kitty"\n\}/);
  t = O.envSet(t, "XMODIFIERS", null);
  assert.match(t, /XMODIFIERS null/);
  t = O.envRemove(t, "DISPLAY");
  assert.doesNotMatch(t, /DISPLAY/);
  assert.match(t, /\/\/ input method note/);
  assert.match(O.envSet("prefer-no-csd\n", "A", "1"), /environment \{\n\s+A "1"\n\}/);
});

test("schemas: every item has a label/desc/kind, groups, and the keys the shell writes itself are left out", () => {
  for (const s of [O.LAYOUT, O.MISC]) for (const i of s) assert.ok(i.key && i.label && i.desc && i.kind && i.group, i.key);
  const keys = O.LAYOUT.concat(O.MISC).map(i => i.key);
  for (const own of ["layout.gaps", "layout.center-focused-column", "layout.focus-ring.width", "cursor.xcursor-theme", "prefer-no-csd"]) assert.ok(!keys.includes(own), own);
  assert.ok(K.parse(MISC));
});

test("review: a widths list is refilled where it is, not moved to the end of the block", () => {
  const t = O.write(LAYOUT, item(O.LAYOUT, "layout.preset-column-widths"), [{ kind: "proportion", v: 0.5 }]);
  assert.ok(t.indexOf("preset-column-widths") < t.indexOf("struts"));
  assert.deepEqual(O.read(t, O.LAYOUT)["layout.preset-column-widths"], [{ kind: "proportion", v: 0.5 }]);
});

test("input schema: extra input options, inside input { }, none of the ones the shell writes", () => {
  const keys = O.INPUT.map(i => i.key);
  for (const k of keys) assert.ok(k.startsWith("input."), k);
  for (const own of ["input.touchpad.tap", "input.touchpad.natural-scroll", "input.mouse.accel-speed", "input.focus-follows-mouse", "input.keyboard.numlock", "input.touchpad.dwt"]) assert.ok(!keys.includes(own), own);
  assert.ok(keys.includes("input.workspace-auto-back-and-forth"));
  const t = O.write("input {\n    focus-follows-mouse // keep\n}\n", item(O.INPUT, "input.touchpad.scroll-method"), "two-finger");
  assert.match(t, /focus-follows-mouse \/\/ keep\n\s+touchpad \{\n\s+scroll-method "two-finger"\n\s+\}/);
});

test("bool kind: written bare (drag false), read back", () => {
  const t = O.write("input {\n}\n", item(O.INPUT, "input.touchpad.drag"), false);
  assert.match(t, /drag false/);
  assert.equal(O.read(t, O.INPUT)["input.touchpad.drag"], false);
});

test("KDL strings: \\u{…} escapes and raw strings read as niri reads them, never a throw", () => {
    const N = require("../lib/niriopts.js"), A = require("../lib/nirianim.js"), W = require("../lib/winrules.js"), K = require("../lib/kdl.js");
    const cases = [['"~/Pictures/\\u{41}x.png"', "~/Pictures/Ax.png"], ['r"~/Pictures/a.png"', "~/Pictures/a.png"], ['r#"a"b"#', 'a"b'],
                   ['#"x\\y"#', "x\\y"], ['"a\\tb\\n\\"q\\"\\\\"', 'a\tb\n"q"\\'], ['"bad \\u{zz} \\q"', "bad \\u{zz} \\q"], ["plain", "plain"]];
    for (const [raw, want] of cases) assert.equal(K.kdlString(raw), want, raw);
    assert.doesNotThrow(() => N.read('screenshot-path "~/Pictures/\\u{41}x.png"\nenvironment { FOO r"a\\b"; }\n', N.MISC));
    const v = N.read('screenshot-path r"~/Pictures/a.png"\nenvironment { FOO r"a\\b"; }\n', N.MISC);
    assert.equal(v["screenshot-path"], "~/Pictures/a.png");
    assert.deepEqual(v.environment, [["FOO", "a\\b"]]);
    const fs = require("node:fs"), path = require("node:path");
    const body = f => (/\nfunction kdlString\(raw\) \{[\s\S]*?\n\}\n/.exec(fs.readFileSync(path.join(__dirname, "../lib", f), "utf8")) || [""])[0];
    for (const f of ["niriopts.js", "nirianim.js", "winrules.js"]) assert.equal(body(f), body("kdl.js"), f);
    assert.ok(body("kdl.js").length > 100);
    void A; void W;
});

test("tab indicator: options land in one block and read back (6.167.3)", () => {
  let t = "layout {\n    gaps 16\n}\n";
  for (const [k, v] of [["hide-when-single-tab", true], ["position", "right"], ["gap", -4], ["corner-radius", 8], ["active-color", "#ff0000"]]) t = O.write(t, item(O.LAYOUT, "layout.tab-indicator." + k), v);
  assert.equal((t.match(/tab-indicator \{/g) || []).length, 1);
  assert.match(t, /gaps 16/);
  const r = O.read(t, O.LAYOUT);
  assert.deepEqual([r["layout.tab-indicator.hide-when-single-tab"], r["layout.tab-indicator.position"], r["layout.tab-indicator.gap"], r["layout.tab-indicator.active-color"]], [true, "right", -4, "#ff0000"]);
});

test("an option turned on and off again leaves the file as it was (audit 12 R4#11)", () => {
  const t = "layout {\n    gaps 16\n}\n", it = item(O.LAYOUT, "layout.tab-indicator.hide-when-single-tab");
  assert.equal(O.write(O.write(t, it, true), it, false), t);
  const own = "layout {\n    tab-indicator {\n        // mine\n        hide-when-single-tab\n    }\n}\n";
  assert.match(O.write(own, it, false), /tab-indicator \{\n {8}\/\/ mine/);
});
