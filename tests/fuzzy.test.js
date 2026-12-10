const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("../lib/fuzzy.js");

test("no match scores 0, empty query matches", () => {
  assert.equal(F.score("xyz", "Firefox"), 0);
  assert.ok(F.score("", "Firefox") > 0);
});

test("word starts beat mid-word runs", () => {
  assert.ok(F.score("ff", "Firefox") > F.score("ff", "Office Suite"));
  assert.ok(F.score("vsc", "Visual Studio Code") > 0);
  assert.ok(F.score("code", "Visual Studio Code") > F.score("code", "Decoder"));
});

test("prefix beats everything else", () => {
  assert.ok(F.score("ki", "kitty") > F.score("ki", "Disk Info"));
});

test("diacritics are ignored", () => {
  assert.ok(F.score("tieng", "Tiếng Việt") > 0);
  assert.ok(F.score("đa", "Đà Lạt") > 0);
});

test("rank orders by score, boost breaks ties, drops misses", () => {
  const items = [{ n: "Office Suite" }, { n: "Firefox" }, { n: "Terminal" }];
  const r = F.rank("ff", items, i => [i.n], () => 0);
  assert.deepEqual(r.map(i => i.n), ["Firefox", "Office Suite"]);
  const t = [{ n: "Alpha", b: 0 }, { n: "Alpine", b: 5 }];
  assert.deepEqual(F.rank("alp", t, i => [i.n], i => i.b).map(i => i.n), ["Alpine", "Alpha"]);
});

test("rank uses secondary keys at lower weight", () => {
  const items = [{ n: "Files", k: ["nautilus"] }, { n: "Nautilus Game", k: [] }];
  const r = F.rank("nautilus", items, i => [i.n].concat(i.k), () => 0);
  assert.equal(r[0].n, "Nautilus Game");
  assert.equal(r.length, 2);
});

test("empty query ranks by boost then name", () => {
  const items = [{ n: "B", b: 1 }, { n: "A", b: 1 }, { n: "C", b: 9 }];
  assert.deepEqual(F.rank("", items, i => [i.n], i => i.b).map(i => i.n), ["C", "A", "B"]);
});

test("secondary keys must contain the query as a substring", () => {
  const items = [{ n: "Disks", k: "disk drive volume harddisk disc cdrom dvd partition iso image backup restore" }, { n: "Editor", k: "code" }];
  assert.deepEqual(F.rank("code", items, i => [i.n, i.k], () => 0).map(i => i.n), ["Editor"]);
});

test("rank still correct with many items (query folded once)", () => {
  const items = Array.from({ length: 500 }, (_, i) => ({ n: "app" + i }));
  items.push({ n: "Kitty" });
  assert.equal(F.rank("kit", items, i => [i.n], () => 0)[0].n, "Kitty");
});

// clipboard history / pins come newest first: with no query, and on equal scores, the list keeps
// that order instead of sorting by text ("\"I build…" above the entry copied a second ago)
test("keepOrder: empty query and ties keep the input order", () => {
  const items = [{ n: "zeta" }, { n: "\"quoted" }, { n: "# hash" }, { n: "alpha" }];
  assert.deepEqual(F.rank("", items, i => [i.n], () => 0, true).map(i => i.n), ["zeta", "\"quoted", "# hash", "alpha"]);
  const same = [{ n: "b x" }, { n: "a x" }];
  assert.deepEqual(F.rank("x", same, i => [i.n], () => 0, true).map(i => i.n), ["b x", "a x"]);
});

// QML's JS engine (V4) sorts unstably: 60 equal items come back shuffled (checked with qs -p), so
// keepOrder cannot lean on a stable Array.prototype.sort the way node's does
test("keepOrder holds under an unstable sort (QML V4)", () => {
  const orig = Array.prototype.sort;
  Array.prototype.sort = function (cmp) {            // reverses equal neighbours: worst case for ties
    const a = Array.from(this).reverse(); orig.call(a, cmp);
    for (let i = 0; i < a.length; i++) this[i] = a[i];
    return this;
  };
  try {
    const items = Array.from({ length: 30 }, (_, i) => ({ n: "item " + (i % 3) }));
    assert.deepEqual(F.rank("", items, i => [i.n], () => 0, true), items);
  } finally { Array.prototype.sort = orig; }
});

test("launcher clipboard rows (history + pins) keep cliphist / pin order", () => {
  const src = require("fs").readFileSync(require("path").join(__dirname, "../modules/launcher/Launcher.qml"), "utf8");
  const calls = src.split("\n").filter(l => /Fz\.rank\(term, Clipboard\.(entries|pins)/.test(l));
  assert.equal(calls.length, 2);
  for (const l of calls) assert.match(l, /\(\) => 0, true\)/);
});
