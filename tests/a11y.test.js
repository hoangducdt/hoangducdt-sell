"use strict";
// Accessibility (5.59): "reduce motion" stops the shell's animations and its decorative movement
// (orbits, waves, spinning disc, video wallpaper, niri's own animations); "high contrast" raises every
// text role to WCAG AAA (7:1) on the surfaces and takes the glass away.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path");
const S = require("../lib/styles.js");
const P = require("../lib/palette.js");
const rd = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("reduce motion: animations instant, whatever was chosen", () => {
    assert.equal(S.animScale(1.0, false, true), 0);
    assert.equal(S.animScale(2.0, true, true), 0);
    assert.equal(S.animScale(1.0, false, false), 1.0);
    assert.equal(S.animScale(1.0, true), 0.5, "the old two-argument form is unchanged");
});

test("high contrast: text 7:1, primary / outline 4.5:1 on every surface, for the built-in palettes and presets", () => {
    const SURF = ["m3surface", "m3surfaceContainerLow", "m3surfaceContainer", "m3surfaceContainerHigh", "m3surfaceContainerHighest"];
    const palettes = [P.DEFAULT_DARK, P.DEFAULT_LIGHT].concat(P.presetNames().flatMap(n => [P.preset(n, "dark"), P.preset(n, "light")]));
    for (const raw of palettes) {
        const p = P.readable(raw, "aaa");
        const bgs = SURF.map(k => p[k]).filter(P.validHex);
        for (const k of ["m3onSurface", "m3onSurfaceVariant", "m3onBackground"])
            for (const b of bgs) assert.ok(P.contrast(p[k], b) >= 7, k + " " + p[k] + " on " + b);
        for (const k of ["m3primary", "m3outline"])
            for (const b of bgs) assert.ok(P.contrast(p[k], b) >= 4.5, k + " " + p[k] + " on " + b);
    }
    // the normal level is unchanged (AA)
    assert.deepEqual(P.readable(P.DEFAULT_DARK), P.readable(P.DEFAULT_DARK, "aa"));
});

test("theme wiring: the motion switches read Theme.calm; high contrast turns the glass off; niri animations off", () => {
    const theme = rd("theme/Theme.qml");
    assert.match(theme, /readonly property bool reduceMotion: Config\.get\("appearance\.reduceMotion", false\) === true/);
    assert.match(theme, /readonly property bool highContrast: Config\.get\("appearance\.highContrast", false\) === true/);
    assert.match(theme, /readonly property bool calm: performance \|\| reduceMotion/);
    assert.match(theme, /Styles\.animScale\(Config\.get\("appearance\.animScale", 1\.0\), performance, reduceMotion\)/);
    assert.match(theme, /Palette\.readable\([\s\S]*?highContrast \? "aaa" : "aa"/);
    assert.match(theme, /if \(highContrast\)\s*return \{ enabled: false/);
    // decorative movement everywhere follows calm, not performance alone
    const files = ["modules", "components"].flatMap(function walk(d) {
        return fs.readdirSync(path.join(__dirname, "..", d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : /\.qml$/.test(e.name) ? [path.join(d, e.name)] : []);
    });
    for (const f of files) assert.doesNotMatch(rd(f), /Theme\.performance\b/, f);
    assert.match(rd("services/NiriConf.qml"), /animationsOff: GameMode\.active \|\| Config\.get\("appearance\.reduceMotion", false\) === true/);
});

// The bar clock's rolling digits (RollingText) ran 450 ms at every minute tick, on every screen, with
// reduce motion on: a fixed duration does not follow Theme.animScale (measured 2026-12-09: ~35 frames a
// window each minute, the same with reduce motion on and off)
test("rolling digits follow animScale (off when it is 0)", () => {
  const src = rd("components/RollingText.qml");
  assert.doesNotMatch(src, /duration: *\d+\s*;/);
  assert.match(src, /Theme\.animScale > 0/);
  assert.match(src, /duration: Math\.round\(450 \* Theme\.animScale\)/);
});

// Files that still set a fixed animation duration (5.59.1 moves them to Theme.duration / animScale):
// the list may only shrink — a new file with a fixed duration fails here
const FIXED_DURATION_LEFT = [
  "components/WaveRing.qml",   // API default (`property int duration`), stops with Theme.calm
  "modules/ai/AiPanel.qml",
];
test("no new fixed animation durations (they ignore reduce motion)", () => {
  const walk = d => fs.readdirSync(path.join(__dirname, "..", d), { withFileTypes: true })
    .flatMap(e => e.isDirectory() ? walk(d + "/" + e.name) : e.name.endsWith(".qml") ? [d + "/" + e.name] : []);
  const now = walk("modules").concat(walk("components")).filter(f => /duration: *\d+/.test(rd(f))).sort();
  assert.deepEqual(now.filter(f => !FIXED_DURATION_LEFT.includes(f)), []);
});

// A period named on a parent SequentialAnimation and used bare in its child (`duration: lingerEnd`)
// is a ReferenceError at run time (2026-12-09: StyledText marquee, network scan pulses, effect / wallpaper
// previews) — qmllint does not see it. A named duration is always qualified: `<id>.<name>`.
test("named animation durations are qualified (id.name), never a bare name", () => {
  const walk = d => fs.readdirSync(path.join(__dirname, "..", d), { withFileTypes: true })
    .flatMap(e => e.isDirectory() ? walk(d + "/" + e.name) : e.name.endsWith(".qml") ? [d + "/" + e.name] : []);
  const bad = [];
  for (const f of walk("modules").concat(walk("components")))
    rd(f).split("\n").forEach((l, i) => { if (/duration: *[a-z]\w*\s*(;|\}|$)/.test(l) && !/^\s*(readonly )?property/.test(l)) bad.push(f + ":" + (i + 1)); });
  assert.deepEqual(bad, []);
});
