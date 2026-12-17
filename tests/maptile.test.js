const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../lib/maptile.js");

// 6.73.5: the map widget (OpenStreetMap tiles around a point, cached)
test("tileXY: Web Mercator tile coordinates", () => {
    const a = M.tileXY(0, 0, 1);
    assert.deepEqual([a.x, a.y], [1, 1]);
    const b = M.tileXY(51.5074, -0.1278, 10);          // London: tile 511 / 340 at z10
    assert.equal(Math.floor(b.x), 511);
    assert.equal(Math.floor(b.y), 340);
    const c = M.tileXY(85.1, 180, 2);                   // clamped to the projection's limits
    assert.ok(c.y >= 0 && c.x <= 4);
});

test("layout: tiles cover the box, the point at its centre, x wraps, y off the map skipped", () => {
    const l = M.layout(21.03, 105.85, 12, 400, 300);
    const p = M.tileXY(21.03, 105.85, 12);
    // the tile holding the point sits so the point lands on (200, 150)
    const home = l.find(t => t.x === Math.floor(p.x) && t.y === Math.floor(p.y));
    assert.ok(home);
    assert.ok(Math.abs(home.left + (p.x - home.x) * 256 - 200) < 1e-6);
    assert.ok(Math.abs(home.top + (p.y - home.y) * 256 - 150) < 1e-6);
    // every pixel of the box is covered
    for (const [px, py] of [[0, 0], [399, 0], [0, 299], [399, 299], [200, 150]])
        assert.ok(l.some(t => px >= t.left && px < t.left + 256 && py >= t.top && py < t.top + 256), px + "," + py);
    assert.ok(l.length <= 9);
    const w = M.layout(0, 179.99, 3, 600, 256);
    assert.ok(w.every(t => t.x >= 0 && t.x < 8));
    assert.ok(w.some(t => t.x === 0));                  // across the date line
    assert.ok(M.layout(85, 0, 2, 256, 2000).every(t => t.y >= 0 && t.y < 4));
});

test("parsePlace: 'lat, lon' → point; anything else → null", () => {
    assert.deepEqual(M.parsePlace(" 21.0285, 105.8542 "), { lat: 21.0285, lon: 105.8542 });
    assert.deepEqual(M.parsePlace("-33.86 151.21"), { lat: -33.86, lon: 151.21 });
    for (const s of ["", "Hanoi", "91, 0", "0, 181", "1,2,3", null]) assert.equal(M.parsePlace(s), null, String(s));
});

test("tile url / path / fetch argv", () => {
    const t = { z: 12, x: 3252, y: 1783 };
    assert.equal(M.tileUrl(t), "https://tile.openstreetmap.org/12/3252/1783.png");
    assert.equal(M.tilePath("/c/tiles", t), "/c/tiles/12/3252/1783.png");
    const a = M.fetchArgv("/c/tiles", t);
    assert.equal(a[0], "sh");
    assert.deepEqual(a.slice(-3), ["/c/tiles/12/3252", "/c/tiles/12/3252/1783.png", "https://tile.openstreetmap.org/12/3252/1783.png"]);
    assert.match(a[2], /\[ -s "\$2" \] \|\|/);            // a cached tile is not fetched again
    assert.match(a[2], /--proto =https/);
    assert.match(a[2], /-A "[^"]+"/);                   // the tile policy asks for an identifying agent
    assert.equal(M.fetchArgv("/c", { z: 99, x: 0, y: 0 }), null);
    assert.equal(M.fetchArgv("/c", { z: 2, x: 4, y: 0 }), null);
});

test("osmLink: the place on openstreetmap.org", () => {
    assert.equal(M.osmLink(21.03, 105.85, 12), "https://www.openstreetmap.org/?mlat=21.03&mlon=105.85#map=12/21.03/105.85");
});

test("map widget type: zoom slider, interactive (opens the map)", () => {
    const W = require("../lib/widgets.js");
    assert.equal(W.TYPES.map.interactive, true);
    const z = W.TYPES.map.schema.find(s => s.key === "zoom");
    assert.ok(z.from >= M.MIN_Z && z.to <= M.MAX_Z);
});
