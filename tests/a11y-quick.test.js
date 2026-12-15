// 6.30: quick accessibility menu (system panel): reduce motion, high contrast, large text — the last
// for the shell and GTK apps at once (gsettings text-scaling-factor), the previous sizes put back after.
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../lib/a11y.js");

test("largeOn: both at least ×1.25, the previous sizes kept; largeOff puts them back", () => {
    const s = A.largeOn(1.0, "1.0\n");
    assert.deepEqual(s, { on: true, shell: 1.0, gtk: 1.0, set: { shell: 1.25, gtk: 1.25 } });
    assert.deepEqual(A.largeOn(1.3, "1.5").set, { shell: 1.3, gtk: 1.5 }, "never smaller than what was chosen");
    assert.deepEqual(A.largeOff({ on: true, shell: 1.1, gtk: 0.9 }), { shell: 1.1, gtk: 0.9 });
    assert.deepEqual(A.largeOff(null), { shell: 1, gtk: 1 });
    assert.deepEqual(A.largeOn(undefined, "junk").set, { shell: 1.25, gtk: 1.25 });
    assert.equal(A.largeOn(1, "").gtk, 1);
});

test("gtkArgv: gsettings set text-scaling-factor, clamped 0.5–3", () => {
    assert.deepEqual(A.gtkArgv(1.25), ["gsettings", "set", "org.gnome.desktop.interface", "text-scaling-factor", "1.25"]);
    assert.equal(A.gtkArgv(9)[4], "3");
    assert.equal(A.gtkArgv("x")[4], "1");
});

test("summary: what is on, in order", () => {
    assert.deepEqual(A.active({ reduceMotion: true, highContrast: false, largeText: true }), ["motion", "large"]);
    assert.deepEqual(A.active({}), []);
});
