// audit 11 R1#8: edge branches no test went through — docker.parse (no access, broken JSON lines),
// clipcrypt.errorOf, lyrics.searchUrl, osk.label, schema.field with anyOf
const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../lib/docker.js");
const C = require("../lib/clipcrypt.js");
const L = require("../lib/lyrics.js");
const O = require("../lib/osk.js");
const S = require("../lib/schema.js");

const M = D.MARK;
test("docker.parse: no docker / no access to the daemon say why, with nothing listed", () => {
    assert.equal(D.parse(M + " missing").state, "missing");
    const r = D.parse(M + " noaccess\npermission denied while trying to connect\n  \n");
    assert.equal(r.state, "noaccess");
    assert.equal(r.reason, "permission denied while trying to connect");
    assert.deepEqual([r.containers, r.images, r.df], [[], [], []]);
    assert.equal(D.parse("").state, "ok");
});
test("docker.parse: broken JSON lines and lines with no real ID are left out; one image read twice once", () => {
    const id = "a".repeat(64);
    const text = [M + " version", "27.1.0",
        M + " ps", "{not json", JSON.stringify({ ID: "nope", Names: "x" }), "42", JSON.stringify({ ID: id, Names: "web,alias", State: "Running" }),
        M + " images", JSON.stringify({ ID: "sha256:" + id, Repository: "<none>", Tag: "<none>" }), "[",
        M + " dangling", JSON.stringify({ ID: "sha256:" + id, Repository: "<none>", Tag: "<none>" }),
        M + " df", "null", JSON.stringify({ Type: "Images", TotalCount: "3", Reclaimable: "1GB (30%)" })].join("\n");
    const r = D.parse(text);
    assert.equal(r.version, "27.1.0");
    assert.deepEqual(r.containers.map(c => [c.name, c.state, c.short]), [["web", "running", "aaaaaaaaaaaa"]]);
    assert.equal(r.images.length, 1);
    assert.equal(r.images[0].dangling, true);
    assert.deepEqual(r.df, [{ type: "Images", total: 3, active: 0, size: "", reclaimable: "1GB" }]);
});
test("clipcrypt.errorOf: 0 is no error; an unknown code reads as the write error", () => {
    assert.equal(C.errorOf(0), "");
    assert.match(C.errorOf(2), /ví khoá/);
    assert.equal(C.errorOf(99), C.errorOf(1));
    assert.equal(C.errorOf(-1), C.errorOf(1));
});
test("lyrics.searchUrl: no artist searches by the title alone; the title is cleaned and encoded", () => {
    assert.equal(L.searchUrl("", "Song (Official Video)"), "https://lrclib.net/api/search?q=Song");
    assert.equal(L.searchUrl("A & B", "Song ft. C"), "https://lrclib.net/api/search?q=" + encodeURIComponent("A & B Song"));
});
test("osk.label: a fixed label wins; letters flip with Shift xor Caps, other keys with Shift only", () => {
    const st = (shift, caps) => Object.assign(O.initial(), { shift, caps });
    assert.equal(O.label({ label: "Tab", c: "x" }, st(true, false)), "Tab");
    assert.equal(O.label({ c: "a", s: "A" }, st(false, false)), "a");
    assert.equal(O.label({ c: "a", s: "A" }, st(true, false)), "A");
    assert.equal(O.label({ c: "a", s: "A" }, st(false, true)), "A");
    assert.equal(O.label({ c: "a", s: "A" }, st(true, true)), "a");
    assert.equal(O.label({ c: "1", s: "!" }, st(false, true)), "1");
    assert.equal(O.label({ c: "1", s: "!" }, st(true, false)), "!");
});
test("schema.field: anyOf with an enum and another type is an enum that takes free text; without an enum its type", () => {
    const f = S.field({}, "k", { anyOf: [{ enum: ["a", "b"], description: "pick" }, { type: "string" }] });
    assert.deepEqual([f.kind, f.enum, f.free, f.desc], ["enum", ["a", "b"], true, "pick"]);
    const g = S.field({}, "k", { oneOf: [{ enum: ["x"] }] });
    assert.deepEqual([g.kind, g.free], ["enum", false]);
    const h = S.field({}, "k", { anyOf: [{ type: "null" }, { type: "integer" }] });
    assert.equal(h.kind, "number");
});
