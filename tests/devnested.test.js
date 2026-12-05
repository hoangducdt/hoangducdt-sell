// audit 4 R3#L3 / R5#P5: the nested niri (scripts/dev-nested.sh) left the real session alone only in
// part — a lock flag from an earlier run opened it locked, its portals used the real runtime dir (the
// real document portal failed), and every run left ~8 D-Bus-started processes behind. Checked on a
// real session (2026-12-05); kept here so the three guards stay.
const test = require("node:test");
const assert = require("node:assert/strict");
const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../scripts/dev-nested.sh"), "utf8");

test("dev-nested: one systemd scope (--stop ends everything), the lock flag cleared, D-Bus on the private runtime dir", () => {
    assert.match(s, /systemd-run --user --scope [^\n]*--unit="\$UNIT"/);
    assert.match(s, /--stop\) *\]?|"\$\{1:-\}" = --stop/);
    assert.match(s, /rm -f -- "\$R\/hoangducdt-locked"/);
    assert.match(s, /XDG_RUNTIME_DIR="\$R" WAYLAND_DISPLAY="\$rt\/[^"]*" dbus-run-session/);
});

// audit 4 R1#L7: one matugen failing ended scheme-previews.sh, the others ran on in the background
test("scheme-previews.sh: its matugen jobs are killed when it ends (and the trap can't fail it under set -e)", () => {
    const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../scripts/scheme-previews.sh"), "utf8");
    assert.match(s, /trap 'kill "\$\{pids\[@\]\}" 2>\/dev\/null \|\| true; rm -rf "\$tmp"' EXIT/);
});
