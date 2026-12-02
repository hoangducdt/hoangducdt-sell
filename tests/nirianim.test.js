const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../lib/nirianim.js");

const SAMPLE = `    animations {
        // slow everything down
        slowdown 1.5
        workspace-switch {
            spring damping-ratio=1.0 stiffness=1000 epsilon=0.0001
        }
        window-open {
            duration-ms 200
            curve "ease-out-quad"
        }
        window-close { off; }
        future-thing 3
    }
`;

test("parse: global off/slowdown, spring or easing per animation, off, unknown lines kept", () => {
  const m = A.parse(SAMPLE);
  assert.equal(m.off, false);
  assert.equal(m.slowdown, 1.5);
  assert.deepEqual(m.anims["workspace-switch"], { kind: "spring", "damping-ratio": 1, stiffness: 1000, epsilon: 0.0001 });
  assert.deepEqual(m.anims["window-open"], { kind: "easing", "duration-ms": 200, curve: "ease-out-quad" });
  assert.deepEqual(m.anims["window-close"], { off: true });
  assert.deepEqual(m.extra, ["// slow everything down", "future-thing 3"]);   // comments are kept
});

test("serialize: niri syntax, floats with a point, round trip", () => {
  const m = A.parse(SAMPLE);
  const t = A.serialize(m);
  assert.match(t, /^animations \{/m);
  assert.match(t, /slowdown 1\.5/);
  assert.match(t, /workspace-switch \{\n\s+spring damping-ratio=1\.0 stiffness=1000 epsilon=0\.0001\n\s+\}/);
  assert.match(t, /window-open \{\n\s+duration-ms 200\n\s+curve "ease-out-quad"\n\s+\}/);
  assert.match(t, /window-close \{ off; \}/);
  assert.match(t, /future-thing 3/);
  assert.deepEqual(A.parse(t), m);
});

test("every niri animation is known; defaults for a newly tuned one", () => {
  for (const k of ["workspace-switch", "window-open", "window-close", "horizontal-view-movement", "window-movement", "window-resize", "config-notification-open-close", "exit-confirmation-open-close", "screenshot-ui-open", "overview-open-close", "recent-windows-close"])
    assert.ok(A.ANIMS.some(a => a.key === k), k);
  for (const a of A.ANIMS) assert.ok(a.label && a.desc, a.key);
  assert.equal(A.defaultOf("spring").kind, "spring");
  assert.equal(A.defaultOf("easing").curve, "ease-out-cubic");
  assert.ok(A.CURVES.includes("ease-out-expo"));
  const off = A.serialize({ off: true, slowdown: null, anims: {}, extra: [] });
  assert.match(off, /animations \{\n\s+off\n\}/);
});

test("preview: spring position (critically/under/over damped) and easing curves go 0 → 1", () => {
  for (const dr of [1, 0.5, 2]) {
    assert.equal(A.springAt(0, dr, 800), 0);
    assert.ok(Math.abs(A.springAt(1.5, dr, 800) - 1) < 0.01, "settles " + dr);
  }
  assert.ok(Math.max(...[0.05, 0.1, 0.15, 0.2].map(t => A.springAt(t, 0.3, 800))) > 1, "underdamped overshoots");
  for (const c of A.CURVES) { assert.equal(A.easeAt(0, c), 0); assert.equal(A.easeAt(1, c), 1); }
  assert.ok(A.easeAt(0.5, "ease-out-expo") > A.easeAt(0.5, "ease-out-quad"));
  assert.equal(A.easeAt(0.5, "linear"), 0.5);
  assert.ok(A.springDuration(1, 1000, 0.0001) > 0.2 && A.springDuration(1, 1000, 0.0001) < 1.5);
});

test("review: cubic-bezier curves, custom shaders, empty blocks, comments and other nodes survive a save", () => {
  const src = `// my animations
animations {
    // tuned by hand
    window-open {
        duration-ms 200
        curve "cubic-bezier" 0.05 0.7 0.1 1
        custom-shader r"
            vec4 open_color(vec3 coords_geo, vec3 size_geo) { return vec4(1.0); }
        "
    }
    window-resize {}
}
/-animations { off; }
`;
  const m = A.parse(src);
  assert.deepEqual(m.anims["window-open"].bezier, [0.05, 0.7, 0.1, 1]);
  assert.equal(m.anims["window-resize"], undefined);
  const t = A.serialize(m);
  for (const want of ['curve "cubic-bezier" 0.05 0.7 0.1 1.0', "custom-shader r\"", "vec4 open_color", "// tuned by hand", "// my animations", "/-animations { off; }"])
    assert.ok(t.includes(want), want);
  assert.doesNotMatch(t, /window-resize/);
  assert.equal(A.serialize(A.parse(t)), t);
  // the bezier preview goes 0 → 1
  assert.equal(A.easeAt(0, "cubic-bezier", [0.05, 0.7, 0.1, 1]), 0);
  assert.ok(Math.abs(A.easeAt(1, "cubic-bezier", [0.05, 0.7, 0.1, 1]) - 1) < 1e-6);
  assert.ok(A.easeAt(0.3, "cubic-bezier", [0.05, 0.7, 0.1, 1]) > 0.5);
});

// CodeQL #2 (ReDoS): "//" lines could be split many ways ("////…" = several "//" runs) → exponential
test("gapLines: comment detection is linear", () => {
  const N = require("../lib/nirianim.js");
  const t = Date.now();
  assert.deepEqual(N.gapLines("/".repeat(40) + "\nx"), ["/".repeat(40) + "\nx"]);
  assert.ok(Date.now() - t < 200, "took " + (Date.now() - t) + " ms");
  assert.deepEqual(N.gapLines("// a\n  // b\n\n"), ["// a", "// b"]);
  assert.deepEqual(N.gapLines("/-node 1"), ["/-node 1"]);
});
