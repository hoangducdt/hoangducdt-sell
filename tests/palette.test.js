const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/palette.js");

const HEX = /^#[0-9a-f]{6}$/;

test("DEFAULT_DARK has every role as hex", () => {
  for (const r of P.ROLES) assert.match(P.DEFAULT_DARK[r], HEX, r);
  assert.ok(P.ROLES.includes("m3surfaceContainerHigh"));
  assert.ok(P.ROLES.includes("m3onPrimary"));
});

test("fromScheme maps snake_case roles to m3camelCase", () => {
  const p = P.fromScheme({ primary: "#112233", on_surface_variant: "#AABBCC" });
  assert.equal(p.m3primary, "#112233");
  assert.equal(p.m3onSurfaceVariant, "#aabbcc");
});

test("fromScheme fills missing roles from fallback", () => {
  const p = P.fromScheme({ primary: "#112233" });
  assert.equal(p.m3surface, P.DEFAULT_DARK.m3surface);
  const l = P.fromScheme({}, P.DEFAULT_LIGHT);
  assert.equal(l.m3surface, P.DEFAULT_LIGHT.m3surface);
});

test("fromScheme accepts matugen nested shapes and ignores invalid values", () => {
  const p = P.fromScheme({ colors: { primary: { default: { hex: "#010203" } }, secondary: "nothex" } });
  assert.equal(p.m3primary, "#010203");
  assert.equal(p.m3secondary, P.DEFAULT_DARK.m3secondary);
  assert.deepEqual(P.fromScheme(null), P.DEFAULT_DARK);
});

test("fromBase derives a full palette from a few colors", () => {
  const p = P.fromBase({ bg: "#1e1e2e", fg: "#cdd6f4", accent: "#89b4fa", accent2: "#f5c2e7", accent3: "#a6e3a1", error: "#f38ba8" });
  for (const r of P.ROLES) assert.match(p[r], HEX, r);
  assert.equal(p.m3primary, "#89b4fa");
  assert.equal(p.m3surface, "#1e1e2e");
});

test("presets resolve and are complete", () => {
  assert.ok(P.presetNames().includes("catppuccin"));
  for (const n of P.presetNames()) for (const r of P.ROLES) assert.match(P.preset(n, "dark")[r], HEX, n + r);
  assert.deepEqual(P.preset("nope", "dark"), P.DEFAULT_DARK);
});

test("mix blends hex colors", () => {
  assert.equal(P.mix("#000000", "#ffffff", 0.5), "#808080");
  assert.equal(P.mix("#ff0000", "#0000ff", 0), "#ff0000");
});

test("fromScheme picks the requested mode from matugen 4 shape", () => {
  const j = { colors: { primary: { dark: "#111111", light: "#eeeeee", default: "#111111" } } };
  assert.equal(P.fromScheme(j, P.DEFAULT_LIGHT, "light").m3primary, "#eeeeee");
  assert.equal(P.fromScheme(j, P.DEFAULT_DARK, "dark").m3primary, "#111111");
});

test("fromScheme reads matugen 2 shape colors.<mode>.<role>", () => {
  const j = { colors: { dark: { primary: "#123456" }, light: { primary: "#abcdef" } } };
  assert.equal(P.fromScheme(j, P.DEFAULT_DARK, "dark").m3primary, "#123456");
  assert.equal(P.fromScheme(j, P.DEFAULT_LIGHT, "light").m3primary, "#abcdef");
});

test("fromScheme flat file with schemeMode mismatching requested mode is ignored", () => {
  const j = { mode: "dark", primary: "#123456" };
  assert.equal(P.fromScheme(j, P.DEFAULT_LIGHT, "light").m3primary, P.DEFAULT_LIGHT.m3primary);
  assert.equal(P.fromScheme(j, P.DEFAULT_DARK, "dark").m3primary, "#123456");
});

test("validHex and fromBase reject invalid colours", () => {
  assert.equal(P.validHex("#ABCDEF"), "#abcdef");
  assert.equal(P.validHex("#abc"), null);
  assert.equal(P.validHex("red"), null);
  const p = P.fromBase({ bg: "#111418", fg: "#e1e2e8", accent: "red", accent2: "#abc", accent3: "#d3bfe6", error: "#ffb4ab" });
  for (const r of P.ROLES) assert.match(p[r], HEX, r);
});

test("theme presets: many themes, valid hex, labels, swatches, light falls back to dark", () => {
    const P2 = require("../lib/palette.js");
    const names = P2.presetNames();
    assert.ok(names.length >= 25, "presets: " + names.length);
    for (const n of names) {
        const b = P2.PRESETS[n].dark;
        for (const k of ["bg", "fg", "accent", "accent2", "accent3", "error"]) assert.match(b[k], /^#[0-9a-f]{6}$/i, n + "." + k);
        assert.ok(P2.presetLabel(n).length > 0);
        assert.equal(P2.presetSwatch(n, "dark").length, 6);
        const light = P2.preset(n, "light");
        assert.ok(light.m3primary && light.m3surface, n);
    }
    assert.equal(P2.presetLabel("catppuccin"), "Mocha");
});

test("user themes: resolved from config, light falls back to dark, unknown → default", () => {
  const P3 = require("../lib/palette.js");
  const users = { "user-x": { label: "X", dark: { bg: "#101010", fg: "#eeeeee", accent: "#ff0000", accent2: "#00ff00", accent3: "#0000ff", error: "#ff00ff" } } };
  assert.equal(P3.preset("user-x", "dark", users).m3primary, "#ff0000");
  assert.equal(P3.preset("user-x", "light", users).m3surface, "#101010");
  assert.equal(P3.preset("user-nope", "dark", users).m3surface, P3.DEFAULT_DARK.m3surface);
  assert.equal(P3.presetLabel("user-x", users), "X");
  assert.equal(P3.presetSwatch("user-x", "dark", users)[2], "#ff0000");
});

test("sourceIndex: matugen's source colour index 0..4 (0 = most dominant); anything else is 0", () => {
    const P = require("../lib/palette.js");
    assert.equal(P.sourceIndex(2), 2);
    assert.equal(P.sourceIndex("3"), 3);
    for (const v of [undefined, null, -1, 5, 1.5, "x", "1; rm -rf /"]) assert.equal(P.sourceIndex(v), 0, String(v));
});

test("contrast: WCAG ratio (black on white 21, same colour 1)", () => {
    const P = require("../lib/palette.js");
    assert.ok(Math.abs(P.contrast("#000000", "#ffffff") - 21) < 0.01);
    assert.equal(P.contrast("#777777", "#777777"), 1);
});

test("readable: text roles reach WCAG AA on every surface, for every preset in both modes", () => {
    const P = require("../lib/palette.js");
    const surfaces = ["m3surface", "m3surfaceContainerLow", "m3surfaceContainer", "m3surfaceContainerHigh", "m3surfaceContainerHighest"];
    const palettes = [["default light", P.DEFAULT_LIGHT], ["default dark", P.DEFAULT_DARK],
        ["washed", P.fromBase({ bg: "#f4eef0", fg: "#8a8085", accent: "#e8b4c0" })]];
    for (const n of P.presetNames()) for (const m of ["dark", "light"]) palettes.push([n + " " + m, P.preset(n, m, {})]);
    const bad = [];
    for (const [name, raw] of palettes) {
        const p = P.readable(raw);
        for (const s of surfaces) {
            if (P.contrast(p.m3onSurface, p[s]) < 4.5) bad.push(name + " onSurface/" + s);
            if (P.contrast(p.m3onSurfaceVariant, p[s]) < 4.5) bad.push(name + " onSurfaceVariant/" + s);
            if (P.contrast(p.m3primary, p[s]) < 3) bad.push(name + " primary/" + s);
            if (P.contrast(p.m3outline, p[s]) < 3) bad.push(name + " outline/" + s);
        }
        for (const r of ["Primary", "Secondary", "Tertiary", "Error"]) {
            if (P.contrast(p["m3on" + r + "Container"], p["m3" + r.toLowerCase() + "Container"]) < 4.5) bad.push(name + " on" + r + "Container");
            if (P.contrast(p["m3on" + r], p["m3" + r.toLowerCase()]) < 4.5) bad.push(name + " on" + r);
        }
    }
    assert.deepEqual(bad, []);
});

test("readable keeps a palette that already reads well unchanged, and never touches surfaces", () => {
    const P = require("../lib/palette.js");
    const p = P.readable(P.DEFAULT_DARK);
    assert.equal(p.m3surface, P.DEFAULT_DARK.m3surface);
    assert.equal(p.m3onSurface, P.DEFAULT_DARK.m3onSurface);
});

test("glassAlpha: light mode glass is nearly opaque (a dark wallpaper must not show through dark text)", () => {
    const P = require("../lib/palette.js");
    assert.equal(P.glassAlpha(0.55, false), 0.55);
    assert.equal(P.glassAlpha(0.55, true), 0.9);
    assert.equal(P.glassAlpha(0.95, true), 0.95);
});
