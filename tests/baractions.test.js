// 6.57: the user's own mouse actions on any bar module (config bar.actions.<module>).
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../lib/baractions.js");

const all = { clock: { left: "foot", right: " ", middle: "x", scrollUp: "up", scrollDown: "" }, empty: {} };

test("of: only non-blank string commands of known slots", () => {
    assert.deepEqual(A.of(all, "clock"), { left: "foot", middle: "x", scrollUp: "up" });
    assert.deepEqual(A.of(all, "empty"), {});
    assert.deepEqual(A.of(all, "nope"), {});
    assert.deepEqual(A.of(null, "clock"), {});
    assert.deepEqual(A.of({ c: { left: 3, bogus: "y" } }, "c"), {});
});

test("buttons: which mouse buttons the overlay must take (Qt flags: left 1, right 2, middle 4)", () => {
    assert.equal(A.buttons({ left: "a", middle: "b" }), 1 | 4);
    assert.equal(A.buttons({ right: "a" }), 2);
    assert.equal(A.buttons({ scrollUp: "a" }), 0);
    assert.equal(A.hasWheel({ scrollDown: "a" }), true);
    assert.equal(A.hasWheel({ left: "a" }), false);
});

test("command: button / wheel delta → argv, null when that slot has none", () => {
    const s = { left: "foot", scrollUp: "up" };
    assert.deepEqual(A.command(s, "button", 1), ["sh", "-c", "foot"]);
    assert.equal(A.command(s, "button", 2), null);
    assert.deepEqual(A.command(s, "wheel", 120), ["sh", "-c", "up"]);
    assert.equal(A.command(s, "wheel", -120), null);
    assert.equal(A.command(s, "wheel", 0), null);
});

test("set: one slot changed, blank removes it, an emptied module dropped", () => {
    assert.deepEqual(A.set({}, "clock", "left", "foot"), { clock: { left: "foot" } });
    assert.deepEqual(A.set({ clock: { left: "foot" } }, "clock", "left", "  "), {});
    assert.deepEqual(A.set({ clock: { left: "a", right: "b" } }, "clock", "left", ""), { clock: { right: "b" } });
    const src = { clock: { left: "a" } };
    A.set(src, "clock", "right", "b");
    assert.deepEqual(src, { clock: { left: "a" } }, "input left untouched");
});

// 6.62: a right-click menu of the user's own commands (bar.actions.<module>.menu = [{ label, cmd }])
test("menu: entries with a command kept (label defaults to the command), at most 20; right click opens it", () => {
    const m = { clock: { menu: [{ label: "Lịch", cmd: "gnome-calendar" }, { cmd: "  " }, { label: "x" }, { cmd: "date | wl-copy" }, "bad", null] } };
    assert.deepEqual(A.of(m, "clock").menu, [{ label: "Lịch", cmd: "gnome-calendar" }, { label: "date | wl-copy", cmd: "date | wl-copy" }]);
    assert.equal(A.of({ c: { menu: [] } }, "c").menu, undefined);
    assert.equal(A.of({ c: { menu: "x" } }, "c").menu, undefined);
    const many = { c: { menu: Array.from({ length: 30 }, (_, i) => ({ cmd: "c" + i })) } };
    assert.equal(A.of(many, "c").menu.length, 20);
    const s = A.of(m, "clock");
    assert.equal(A.buttons(s), 2);
    assert.equal(A.opensMenu(s, 2), true);
    assert.equal(A.opensMenu(s, 1), false);
    // a right-click command wins over the menu
    assert.equal(A.opensMenu(A.of({ c: { right: "foot", menu: [{ cmd: "a" }] } }, "c"), 2), false);
    assert.deepEqual(A.menuArgv({ label: "a", cmd: "foot -e htop" }), ["sh", "-c", "foot -e htop"]);
    assert.equal(A.menuArgv({ label: "a", cmd: " " }), null);
});

test("setMenu: writes / clears a module's menu, other slots and modules kept", () => {
    const all0 = { clock: { left: "foot" }, tray: { menu: [{ label: "a", cmd: "a" }] } };
    const a = A.setMenu(all0, "clock", [{ label: "", cmd: "htop" }, { label: "n", cmd: "" }]);
    assert.deepEqual(a.clock, { left: "foot", menu: [{ label: "htop", cmd: "htop" }] });
    assert.deepEqual(a.tray, all0.tray);
    assert.deepEqual(all0.clock, { left: "foot" });                // not changed in place
    assert.deepEqual(A.setMenu(a, "tray", []).tray, undefined);    // nothing left: the module's entry goes
    assert.deepEqual(A.setMenu(a, "clock", []).clock, { left: "foot" });
    // set() keeps the menu too
    assert.deepEqual(A.set(a, "clock", "left", "").clock, { menu: [{ label: "htop", cmd: "htop" }] });
});
