// Bar/dock settings: common values plus a screen's own (bar.perScreen.<screen>.<key>, dock.perScreen…)
const test = require("node:test");
const assert = require("node:assert");
const S = require("../lib/screencfg.js");

const data = {
    bar: { autoHide: false, clock: { face: "digital", seconds: false }, modules: { left: ["a"], center: [], right: [] },
           position: "top",
           perScreen: { "DP-3": { autoHide: true, clock: { face: "split" }, modules: { left: [], center: ["clock"], right: [] }, position: "left" } } },
    dock: { iconSize: 30, pinned: ["kitty"], perScreen: { "DP-1": { iconSize: 48 } } }
};

test("a screen's own value wins, else the common one, else the fallback", () => {
    assert.equal(S.get(data, "bar", "DP-3", "autoHide", false), true);
    assert.equal(S.get(data, "bar", "DP-1", "autoHide", true), false);
    assert.equal(S.get(data, "bar", "DP-3", "clock.face", "x"), "split");
    assert.equal(S.get(data, "bar", "DP-3", "clock.seconds", true), false);     // not overridden → common
    assert.deepStrictEqual(S.get(data, "bar", "DP-3", "modules", {}).center, ["clock"]);
    assert.equal(S.get(data, "dock", "DP-1", "iconSize", 0), 48);
    assert.equal(S.get(data, "dock", "", "iconSize", 0), 30);                   // no screen: common
    assert.equal(S.get(data, "dock", "DP-1", "magnify", 1.7), 1.7);
});

test("only the keys meant per screen are read per screen (which screens show it stays common)", () => {
    assert.ok(!S.perScreen("bar", "screens") && !S.perScreen("bar", "enabled"));
    assert.equal(S.get(data, "bar", "DP-3", "position", "top"), "left");   // geometry per screen since 3.18.4
    for (const k of ["modules", "autoHide", "clock.face", "workspaces.face"]) assert.ok(S.perScreen("bar", k), k);
    for (const k of ["iconSize", "pinned", "autoHide", "style"]) assert.ok(S.perScreen("dock", k), k);
    assert.equal(S.perScreen("dock", "opacity"), false);   // one transparency for bar, dock, panels
    assert.ok(!S.perScreen("dock", "screens"));
});

test("set / unset a screen's value; clearing the last one leaves no empty objects", () => {
    let u = {};
    u = S.set(u, "bar", "DP-3", "clock.face", "split");
    u = S.set(u, "bar", "DP-3", "autoHide", true);
    assert.deepStrictEqual(u, { bar: { perScreen: { "DP-3": { clock: { face: "split" }, autoHide: true } } } });
    assert.ok(S.has(u, "bar", "DP-3", "clock.face"));
    u = S.set(u, "bar", "DP-3", "clock.face", undefined);
    assert.ok(!S.has(u, "bar", "DP-3", "clock.face"));
    assert.deepStrictEqual(u, { bar: { perScreen: { "DP-3": { autoHide: true } } } });
    u = S.clear(u, "bar", "DP-3");
    assert.deepStrictEqual(u, {});
    // no screen: the common value
    assert.deepStrictEqual(S.set({}, "dock", "", "iconSize", 40), { dock: { iconSize: 40 } });
    // a key not meant per screen is always written as the common value
    assert.deepStrictEqual(S.set({}, "bar", "DP-3", "screens", ["DP-3"]), { bar: { screens: ["DP-3"] } });
});

test("what a screen overrides (for the Settings badge)", () => {
    assert.deepStrictEqual(S.overrides(data, "bar", "DP-3").sort(), ["autoHide", "clock.face", "modules", "position"]);
    assert.deepStrictEqual(S.overrides(data, "bar", "DP-1"), []);
});

test("input is never mutated", () => {
    const u = { bar: { perScreen: { "DP-3": { autoHide: true } } } };
    const before = JSON.stringify(u);
    S.set(u, "bar", "DP-3", "autoHide", false);
    S.clear(u, "bar", "DP-3");
    assert.equal(JSON.stringify(u), before);
});

test("bar/dock windows read their own screen's values (the reservation window has no `win` in scope)", () => {
    const fs = require("node:fs"), path = require("node:path");
    const bar = fs.readFileSync(path.join(__dirname, "../modules/bar/Bar.qml"), "utf8");
    const ex = bar.slice(bar.indexOf("id: ex"));
    assert.doesNotMatch(ex, /\bwin\./, "the reservation windows are outside the bar window's scope");
    assert.match(ex, /Config\.forScreen\("bar", sname, "autoHide", false\)/);
    assert.match(ex, /Theme\.dockReserveFor\(sname\)/);
    const dock = fs.readFileSync(path.join(__dirname, "../modules/dock/Dock.qml"), "utf8");
    assert.doesNotMatch(dock, /Config\.get\("dock\.(?!enabled|screens)/);
});

test("showing the bar/dock on a screen ([] = every screen)", () => {
    const all = ["DP-1", "DP-3"];
    assert.deepStrictEqual(S.showOn([], all, "DP-3", false), { screens: ["!DP-3"], enabled: true });   // (audit 6 R3#M1)
    assert.deepStrictEqual(S.showOn(["DP-1"], all, "DP-3", true), { screens: [], enabled: true });
    // off on the last screen it was on: turned off, the list kept for when it is turned back on
    assert.deepStrictEqual(S.showOn(["DP-1"], all, "DP-1", false), { screens: ["DP-1"], enabled: false });
    // on again while turned off: on that screen only
    assert.deepStrictEqual(S.showOn(["DP-1"], all, "DP-3", true, false), { screens: ["DP-3"], enabled: true });
    assert.ok(S.isShownOn([], "DP-3", true));
    assert.ok(!S.isShownOn(["DP-1"], "DP-3", true));
    assert.ok(!S.isShownOn([], "DP-1", false));
});

// 4.7.9.1: the default config carries bar.clock.dateFormat, so judging "custom" from the merged data
// made every config without a dateStyle custom. Only the user's own config counts.
test("clock date style: only a dateFormat the user set means custom", () => {
    const Defaults = require("../lib/defaults.js");
    assert.ok(Defaults.DEFAULTS.bar.clock.dateFormat, "(why: the defaults carry a dateFormat)");
    assert.equal(S.dateStyle({}, "DP-1"), "en");
    assert.equal(S.dateStyle({ bar: { clock: { dateFormat: "dd/MM" } } }, "DP-1"), "custom");
    assert.equal(S.dateStyle({ bar: { clock: { dateStyle: "iso", dateFormat: "dd/MM" } } }, "DP-1"), "iso");
    const own = { bar: { clock: { dateStyle: "vi" }, perScreen: { "DP-3": { clock: { dateFormat: "MM" } } } } };
    assert.equal(S.dateStyle(own, "DP-3"), "vi", "a common style is not overridden by a screen's own pattern");
    assert.equal(S.dateStyle({ bar: { perScreen: { "DP-3": { clock: { dateFormat: "MM" } } } } }, "DP-3"), "custom");
    assert.equal(S.dateStyle({ bar: { perScreen: { "DP-3": { clock: { dateFormat: "MM" } } } } }, "DP-1"), "en");
    assert.equal(S.dateStyle({ bar: { perScreen: { "DP-3": { clock: { dateStyle: "iso" } } } } }, "DP-3"), "iso");
    assert.equal(S.dateStyle({}, ""), "en");
});

// 3.18.4.1: the bar's position / thickness / icon size and the dock's position, per screen
test("geometry keys are per screen: bar position/thickness/iconSize, dock position", () => {
    for (const k of ["position", "thickness", "iconSize"]) assert.ok(S.perScreen("bar", k), "bar." + k);
    assert.ok(S.perScreen("dock", "position"));
    assert.ok(!S.perScreen("bar", "screens") && !S.perScreen("bar", "enabled"), "which screens show it stays common");
    const d = { bar: { position: "top", perScreen: { "DP-3": { position: "left", thickness: 30 } } }, dock: { position: "bottom" } };
    assert.equal(S.get(d, "bar", "DP-3", "position", "top"), "left");
    assert.equal(S.get(d, "bar", "DP-1", "position", "top"), "top");
    assert.equal(S.get(d, "bar", "DP-3", "thickness", null), 30);
});

// 3.18.4.3: bar modules size / orient themselves by their own bar's screen, not the common values
test("bar modules read the bar of their own screen (no Theme.barVertical / bar.height / bar.iconSize)", () => {
    const fs = require("node:fs"), path = require("node:path");
    const dir = path.join(__dirname, "../modules/bar");
    const files = fs.readdirSync(dir).filter(f => f.endsWith(".qml")).map(f => path.join(dir, f))
        .concat([path.join(__dirname, "../components/BarChip.qml")]);
    const bad = files.filter(f => /Theme\.(barVertical|barEdge|bar\.(height|iconSize))\b|Theme\.insets\b/.test(fs.readFileSync(f, "utf8")))
        .map(f => path.basename(f));
    assert.deepStrictEqual(bad, []);
});

// 4.7.10.1 (R3#6/R3#7): a screen's own bar/dock settings follow the monitor, not the port
const OUTS = { "DP-1": { name: "DP-1", make: "Maker", model: "WIDE34", serial: "0x0000A1B2" },
               "DP-3": { name: "DP-3", make: "Maker", model: "OFFICE24", serial: "0x01010101" },
               "HDMI-A-1": { name: "HDMI-A-1", make: "Unknown", model: "Unknown", serial: "Unknown" } };
test("idsFromOutputs / screenKey: make model serial; the port when unknown or shared", () => {
    const ids = S.idsFromOutputs(OUTS);
    assert.equal(ids["DP-1"], "Maker WIDE34 0x0000A1B2");
    assert.equal(S.screenKey(ids, "DP-1"), "Maker WIDE34 0x0000A1B2");
    assert.equal(S.screenKey(ids, "HDMI-A-1"), "HDMI-A-1");
    assert.equal(S.screenKey(null, "DP-1"), "DP-1");
    // two identical monitors (same generic serial): each keeps its port
    const twin = S.idsFromOutputs({ "DP-3": OUTS["DP-3"], "DP-2": Object.assign({}, OUTS["DP-3"], { name: "DP-2" }) });
    assert.equal(S.screenKey(twin, "DP-3"), "DP-3");
    assert.equal(S.screenKey(twin, "DP-2"), "DP-2");
    // a dot in a model can't split the config path
    assert.equal(S.idsFromOutputs({ X: { name: "X", make: "A", model: "U2.7", serial: "1" } }).X, "A U2_7 1");
});
test("get/has: the monitor's key first, the old port key still read", () => {
    const ids = S.idsFromOutputs(OUTS), id = ids["DP-1"];
    const old = { bar: { position: "top", perScreen: { "DP-1": { position: "left" } } } };
    assert.equal(S.get(old, "bar", "DP-1", "position", null, ids), "left");
    // moved to another port: found by the monitor
    const moved = { bar: { position: "top", perScreen: { [id]: { position: "right" } } } };
    assert.equal(S.get(moved, "bar", "DP-2", "position", null, { "DP-2": id }), "right");
    assert.ok(S.has(moved, "bar", "DP-2", "position", { "DP-2": id }));
    assert.equal(S.get(moved, "bar", "DP-3", "position", null, ids), "top");
});
test("set: writes under the monitor's key and moves the old port entry over; clear removes both", () => {
    const ids = S.idsFromOutputs(OUTS), id = ids["DP-1"];
    const old = { bar: { perScreen: { "DP-1": { position: "left", thickness: 30 } } } };
    const u = S.set(old, "bar", "DP-1", "position", "right", ids);
    assert.deepEqual(u.bar.perScreen, { [id]: { position: "right", thickness: 30 } });
    const v = S.set(old, "bar", "DP-1", "position", undefined, ids);
    assert.deepEqual(v.bar.perScreen, { [id]: { thickness: 30 } });
    assert.equal((S.clear(old, "bar", "DP-1", ids).bar || {}).perScreen, undefined);
    assert.deepEqual(S.overrides(u, "bar", "DP-1", ids).sort(), ["position", "thickness"]);
    // no ids (not known yet): the port, as before
    assert.deepEqual(S.set({}, "dock", "DP-1", "iconSize", 40).dock.perScreen, { "DP-1": { iconSize: 40 } });
});

// 4.7.10.3: lists of screens (bar.screens, dock.screens) kept as monitor keys, used as ports
test("toPorts/toKeys: a list of screens between monitor keys and the ports they are on now", () => {
    const ids = S.idsFromOutputs(OUTS), id = ids["DP-1"];
    assert.deepEqual(S.toKeys(["DP-1", "HDMI-A-1"], ids), [id, "HDMI-A-1"]);
    assert.deepEqual(S.toPorts([id, "HDMI-A-1", "DP-3"], ids), ["DP-1", "HDMI-A-1", "DP-3"]);
    assert.deepEqual(S.toPorts([id], { "DP-2": id }), ["DP-2"]);            // moved port
    assert.deepEqual(S.toPorts(["Gone 1 2"], ids), ["Gone 1 2"]);           // not connected: kept
    assert.deepEqual(S.toPorts(null, ids), []);
    // perScreen maps (wallpaper.video.resolutionPerScreen): by port
    assert.deepEqual(S.mapToPorts({ [id]: 1080, "DP-3": 720 }, ids), { "DP-1": 1080, "DP-3": 720 });
});
test("mapToPorts: a port's own entry wins over the monitor's (the newer one: set while a twin was plugged in, audit 6 R3#H1)", () => {
    const ids = S.idsFromOutputs(OUTS), id = ids["DP-1"];
    assert.deepEqual(S.mapToPorts({ "DP-1": 720, [id]: 1080 }, ids), { "DP-1": 720 });
    assert.deepEqual(S.mapToPorts({ [id]: 1080, "DP-1": 720 }, ids), { "DP-1": 720 });
    assert.deepEqual(S.mapToPorts({ [id]: 1080 }, ids), { "DP-1": 1080 });
});

test("screen windows read their monitor null-safe (a monitor unplugged: its ShellScreen is null before the window goes) (4.16 M#1, audit 3 R1#8/R1#16)", () => {
    const fs = require("node:fs"), path = require("node:path");
    for (const f of ["modules/bar/Bar.qml", "modules/dock/Dock.qml", "modules/background/Background.qml"])
        assert.doesNotMatch(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), /modelData\.(name|width|height|devicePixelRatio)\b/, f);
    const bat = fs.readFileSync(path.join(__dirname, "../services/Battery.qml"), "utf8");
    assert.doesNotMatch(bat, /notifier\.running/, "a warning while another notify-send runs is not dropped");
    // (Audio's teardown warnings: `?? []` could not help — tests/teardown.test.js, 4.17)
});

// audit 4 R3#H1: a monitor's own settings are saved under its id ("make model serial"); an identical
// monitor plugged in beside it (generic serial) made both fall back to their ports — the id entry
// then applied nowhere: the bar's position, its screen list (bar on no screen at all), per-screen maps
test("twin monitor plugged in: settings saved under the monitor id still apply (get, toPorts, mapToPorts)", () => {
    const mon = { make: "Maker", model: "View27", serial: "0x01010101" };
    const one = S.idsFromOutputs({ "DP-3": { name: "DP-3", ...mon } });
    const two = S.idsFromOutputs({ "DP-3": { name: "DP-3", ...mon }, "HDMI-A-1": { name: "HDMI-A-1", ...mon } });
    const user = S.set({}, "bar", "DP-3", "position", "bottom", one);
    assert.equal(S.get(user, "bar", "DP-3", "position", "top", two), "bottom");
    const saved = S.toKeys(["DP-3"], one);
    const ports = S.toPorts(saved, two);
    assert.ok(ports.includes("DP-3"), JSON.stringify(ports));
    assert.ok(S.isShownOn(ports, "DP-3", true));
    assert.equal(S.mapToPorts({ [saved[0]]: "contain" }, two)["DP-3"], "contain");
    // a value set now, with the twin there, goes to that port and wins over the id entry
    const u2 = S.set(user, "bar", "DP-3", "position", "left", two);
    assert.equal(S.get(u2, "bar", "DP-3", "position", "top", two), "left");
    // audit 6 R3#H1: alone again, the value the user set last stays (it was hidden by the older id entry)
    assert.equal(S.get(u2, "bar", "DP-3", "position", "top", one), "left", "alone again: the value set last");
    // and the next change made alone moves it under the monitor's id (the port entry's values win)
    const u3 = S.set(u2, "bar", "DP-3", "thickness", 40, one);
    assert.equal(S.get(u3, "bar", "DP-3", "position", "top", one), "left");
    assert.equal(u3.bar.perScreen["DP-3"], undefined);
});

// audit 6 R3#H1 (b): a monitor turned off in niri is still listed by `niri msg outputs` — it is no twin
test("idsFromOutputs: an output turned off (no logical / current mode) is not a twin", () => {
    const mon = { make: "Maker", model: "View27", serial: "0x01010101", logical: { x: 0, y: 0 }, current_mode: 0 };
    const ids = S.idsFromOutputs({ "DP-3": { name: "DP-3", ...mon }, "HDMI-A-1": { name: "HDMI-A-1", ...mon, logical: null, current_mode: null } });
    assert.equal(S.screenKey(ids, "DP-3"), "Maker View27 0x01010101");
    assert.equal(ids["HDMI-A-1"], undefined);
    // outputs without those fields (older tests, other sources) still count
    assert.equal(S.idsFromOutputs(OUTS)["DP-1"], "Maker WIDE34 0x0000A1B2");
});

// audit 6 R3#M1: hiding the bar on one screen turned "every screen" ([]) into a list of the screens
// connected then — a monitor plugged in later (unplugged at the time, or new) got no bar. Hiding from
// "every screen" now keeps a list of the screens it is hidden on ("!" + the screen)
test("showOn: hiding on one screen keeps the bar on monitors plugged in later", () => {
    const all = ["eDP-1"];
    const r = S.showOn([], all.concat(["DP-1"]), "DP-1", false);
    assert.deepStrictEqual(r, { screens: ["!DP-1"], enabled: true });
    assert.ok(S.isShownOn(r.screens, "DP-2", true), "plugged in later");
    assert.ok(S.isShownOn(r.screens, "eDP-1", true));
    assert.ok(!S.isShownOn(r.screens, "DP-1", true));
    // shown there again: back to every screen
    assert.deepStrictEqual(S.showOn(r.screens, all.concat(["DP-1"]), "DP-1", true), { screens: [], enabled: true });
    // hidden on every connected screen: off (as before)
    assert.deepStrictEqual(S.showOn(["!DP-1"], ["eDP-1", "DP-1"], "eDP-1", false), { screens: ["!DP-1"], enabled: false });
    // kept by monitor key, used by port
    const ids = { "DP-1": "DELL B 2" };
    assert.deepStrictEqual(S.toKeys(["!DP-1"], ids), ["!DELL B 2"]);
    assert.deepStrictEqual(S.toPorts(["!DELL B 2"], ids), ["!DP-1"]);
    // the bar / dock windows (lib/edgeshape.js)
    const E = require("../lib/edgeshape.js");
    assert.deepStrictEqual(E.allowedScreens(["!DP-1"], ["eDP-1", "DP-1", "DP-2"]), ["eDP-1", "DP-2"]);
});
