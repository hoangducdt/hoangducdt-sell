const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/dispprofiles.js");
const { outputId } = require("../lib/outputs.js");

const mode = (w, h, r) => ({ width: w, height: h, refresh_rate: r });
const lap = (on) => ({ name: "eDP-1", make: "BOE", model: "NE160", serial: "Unknown", modes: [mode(2560, 1600, 165000)], current_mode: on ? 0 : null,
    logical: on ? { x: 0, y: 0, scale: 1.5 } : null });
const ext = (on, x) => ({ name: "DP-2", make: "Acme", model: "View27", serial: "AB12", modes: [mode(3840, 2160, 60000), mode(1920, 1080, 60000)], current_mode: on ? 0 : null,
    logical: on ? { x: x || 0, y: 0, scale: 2 } : null });
const outs = (...o) => Object.fromEntries(o.map(x => [x.name, x]));

test("key: set of connected monitors (also those turned off), order-free, by monitor id", () => {
    const a = P.profileKey(P.list(outs(lap(true), ext(true))), outputId);
    const b = P.profileKey(P.list(outs(ext(false), lap(true))), outputId);
    assert.equal(a, b);
    assert.ok(a.includes("Acme View27 AB12") && a.includes("eDP-1"));
    assert.notEqual(a, P.profileKey(P.list(outs(lap(true))), outputId));
});

test("capture: on/off, mode, scale, position of every connected monitor", () => {
    const c = P.capture(P.list(outs(lap(false), ext(true, 0))), outputId);
    assert.deepEqual(c["eDP-1"], { on: false });
    assert.deepEqual(c["Acme View27 AB12"], { on: true, mode: "3840x2160@60.000", scale: 2, x: 0, y: 0 });
});

test("plan: no saved profile for this set → nothing applied", () => {
    assert.deepEqual(P.plan(null, P.list(outs(lap(true), ext(true, 2560))), outputId), []);
    assert.deepEqual(P.plan(undefined, P.list(outs(lap(true))), outputId), []);
});

test("plan: dock plugged → external on first, built-in off last; already matching → nothing", () => {
    const docked = P.list(outs(lap(true), ext(true, 1707)));
    const prof = { "eDP-1": { on: false }, "Acme View27 AB12": { on: true, mode: "3840x2160@60.000", scale: 2, x: 0, y: 0 } };
    const cmds = P.plan(prof, docked, outputId);
    assert.deepEqual(cmds, [
        ["niri", "msg", "output", "DP-2", "position", "set", "0", "0"],
        ["niri", "msg", "output", "eDP-1", "off"],
    ]);
    assert.deepEqual(P.plan(prof, P.list(outs(lap(false), ext(true, 0))), outputId), []);
});

test("plan: a monitor turned on gets on, then its mode / scale / position", () => {
    const prof = { "eDP-1": { on: true, mode: "2560x1600@165.000", scale: 1.25, x: 0, y: 0 } };
    assert.deepEqual(P.plan(prof, P.list(outs(lap(false))), outputId), [
        ["niri", "msg", "output", "eDP-1", "on"],
        ["niri", "msg", "output", "eDP-1", "mode", "2560x1600@165.000"],
        ["niri", "msg", "output", "eDP-1", "scale", "1.25"],
        ["niri", "msg", "output", "eDP-1", "position", "set", "0", "0"],
    ]);
});

test("plan: never turns off the last monitor that is on", () => {
    const prof = { "eDP-1": { on: false }, "Acme View27 AB12": { on: false } };
    const cmds = P.plan(prof, P.list(outs(lap(true), ext(true, 1707))), outputId);
    assert.equal(cmds.filter(c => c[4] === "off").length, 1, "one stays on");
    const dark = P.plan({ "eDP-1": { on: false } }, P.list(outs(lap(false))), outputId);
    assert.deepEqual(dark, [["niri", "msg", "output", "eDP-1", "on"]]);
});

test("plan: every monitor off (dock pulled while the built-in was off), no profile → turn them on", () => {
    assert.deepEqual(P.plan(null, P.list(outs(lap(false))), outputId), [["niri", "msg", "output", "eDP-1", "on"]]);
});

test("plan: a mode the monitor does not offer is skipped, monitors missing from the profile are left alone", () => {
    const prof = { "Acme View27 AB12": { on: true, mode: "1234x567@60.000", scale: 2, x: 0, y: 0 } };
    assert.deepEqual(P.plan(prof, P.list(outs(lap(true), ext(true, 0))), outputId), []);
});

const twin = (port, x) => ({ name: port, make: "Same", model: "M27", serial: "0x01010101", modes: [mode(2560, 1440, 144000)], current_mode: 0,
    logical: { x, y: 0, scale: 1 } });
test("twin monitors: keyed by make/model/serial + their order, not the ports (audit 5 R3#11)", () => {
    const a = P.list(outs(twin("DP-1", 0), twin("DP-2", 2560)));
    const key = P.profileKey(a, outputId);
    assert.equal(key, "Same M27 0x01010101 #1 + Same M27 0x01010101 #2");
    const prof = P.capture(a, outputId);
    assert.deepEqual(Object.keys(prof).sort(), ["Same M27 0x01010101 #1", "Same M27 0x01010101 #2"]);
    const b = P.list(outs(twin("DP-5", 2560), twin("DP-6", 0)));
    assert.equal(P.profileKey(b, outputId), key);
    assert.deepEqual(P.plan(prof, b, outputId), [
        ["niri", "msg", "output", "DP-5", "position", "set", "0", "0"],
        ["niri", "msg", "output", "DP-6", "position", "set", "2560", "0"],
    ]);
});

test("port renamed (one monitor, a real serial): same key, profile applies (audit 5 R3#11)", () => {
    const prof = P.capture(P.list(outs(lap(true), ext(true, 1707))), outputId);
    const moved = Object.assign(ext(true, 0), { name: "DP-7" });
    const now = P.list(outs(lap(true), moved));
    assert.equal(P.profileKey(now, outputId), P.profileKey(P.list(outs(lap(true), ext(true, 1707))), outputId));
    assert.deepEqual(P.plan(prof, now, outputId), [["niri", "msg", "output", "DP-7", "position", "set", "1707", "0"]]);
});

test("capture keeps transform and VRR; plan restores them; an old profile leaves them alone (audit 12 R3#5)", () => {
    const O = require("../lib/outputs.js"), all = P.list(outs(ext(true, 0)));
    const as = (transform, vrr) => () => ({ transform, vrr });
    const prof = P.capture(all, outputId, as("90", "demand"));
    assert.deepEqual([prof["Acme View27 AB12"].transform, prof["Acme View27 AB12"].vrr], ["90", "demand"]);
    assert.deepEqual(P.plan(prof, all, outputId, as("normal", "off")).map(c => c.slice(4)), [["transform", "90"], ["vrr", "on", "--on-demand"]]);
    assert.deepEqual(P.plan(prof, all, outputId, as("90", "demand")), []);
    assert.deepEqual(P.plan(P.capture(all, outputId), all, outputId, as("180", "on")), []);
    assert.deepEqual(Object.keys(P.capture(all, outputId, as(undefined, undefined))["Acme View27 AB12"]), ["on", "mode", "scale", "x", "y"]);
    assert.equal(O.transformName("90"), "90");
});
