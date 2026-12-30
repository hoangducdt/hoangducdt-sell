const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const G = require("../lib/gpuprocs.js");

const PMON = `# gpu         pid   type     sm    mem    enc    dec    jpg    ofa     fb   ccpm    command 
# Idx           #    C/G      %      %      %      %      %      %     MB     MB    name 
    0       1821     G     36     24      -      -      -      -    577      0    niri           
    0     386859   C+G      -      -      -      -      -      -    350      0    mpvpaper       
    1       1821     G     40      1      -      -      -      -     23      0    niri           
    0    1519972   C+G      -      -      -      -      -      -     77      0    renderD128 --cr
    1          -     -      -      -      -      -      -      -      -      -    -              `.split("\n");

test("pmon: columns by name; a dash is unknown, not zero; two cards add memory and keep the busier one", () => {
    const h = G.pmonHeader(PMON[0]);
    assert.equal(G.pmonHeader(PMON[1]), null);
    assert.equal(G.pmonHeader(PMON[2]), null);
    assert.deepEqual(G.pmon(h, PMON), { 1821: { gpu: 40, vram: 600 * 1048576 }, 386859: { gpu: null, vram: 350 * 1048576 }, 1519972: { gpu: null, vram: 77 * 1048576 } });
    assert.deepEqual(G.pmon(null, PMON), {});
    const old = G.pmonHeader("# gpu        pid  type    sm   mem   enc   dec    fb   command");
    assert.deepEqual(G.pmon(old, ["    0       1821     G     5     2     0     0    100    niri"]), { 1821: { gpu: 5, vram: 100 * 1048576 } });
});

const fd = (pid, n, keys) => Object.entries(keys).map(([k, v]) => `/proc/${pid}/fdinfo/${n}:drm-${k}:\t${v}`).join("\n");

test("fdinfo: time on an engine between two samples, one client counted once however many files share it", () => {
    const at = (up, gfx, other) => G.fdinfo([`#gpu ${up}`,
        fd(100, 5, { driver: "amdgpu", "client-id": 7, pdev: "0000:03:00.0", "engine-gfx": gfx + " ns", "engine-dec": "0 ns", "memory-vram": "2048 KiB", "memory-gtt": "9 KiB" }),
        fd(100, 6, { driver: "amdgpu", "client-id": 7, pdev: "0000:03:00.0", "engine-gfx": gfx + " ns", "engine-dec": "0 ns", "memory-vram": "2048 KiB", "memory-gtt": "9 KiB" }),
        fd(200, 5, { driver: "amdgpu", "client-id": 7, pdev: "0000:03:00.0", "engine-gfx": gfx + " ns" }),
        fd(100, 9, { driver: "amdgpu", "client-id": 8, pdev: "0000:03:00.0", "engine-gfx": other + " ns", "resident-vram": "1 MiB", "total-vram": "50 MiB" })].join("\n"));
    const a = at(10, 1e9, 0), b = at(12, 1.5e9, 0.5e9);
    assert.deepEqual(G.fromFdinfo(null, a), { 100: { gpu: null, vram: 3 * 1048576 } });
    assert.deepEqual(G.fromFdinfo(a, b), { 100: { gpu: 50, vram: 3 * 1048576 } });
    assert.equal(G.fromFdinfo(b, at(14, 0, 0))[100].gpu, 0, "a counter that went back is idle, not negative");
});

test("fdinfo: engines that count cycles, engines with several units, a card without its own memory", () => {
    const xe = (c, t) => G.fdinfo(`#gpu ${t}\n` + fd(5, 3, { driver: "xe", "client-id": 1, pdev: "x", "cycles-rcs": c, "total-cycles-rcs": t * 1000, "resident-vram0": "4 MiB" }));
    assert.deepEqual(G.fromFdinfo(xe(0, 1), xe(250, 2)), { 5: { gpu: 25, vram: 4 * 1048576 } });
    const i915 = (ns, t) => G.fdinfo(`#gpu ${t}\n` + fd(5, 3, { driver: "i915", "client-id": 1, pdev: "x", "engine-video": ns + " ns", "engine-capacity-video": "2", "total-system0": "8 MiB" }));
    assert.deepEqual(G.fromFdinfo(i915(0, 1), i915(1e9, 2)), { 5: { gpu: 50, vram: null } });
    assert.deepEqual(G.fdinfo(""), { at: null, clients: {} });
});

test("fdinfo: the shell command runs here without an error and gives its time", () => {
    assert.ok(G.fdinfo(execFileSync("sh", ["-c", G.FD_SH], { encoding: "utf8" })).at > 0);
});

test("sources: only the ones the machine has; both on a laptop with two cards", () => {
    assert.deepEqual(G.sources(null), { pmon: false, fdinfo: false });
    assert.deepEqual(G.sources({ nvidia: "/x", smi: true, cards: 1 }), { pmon: true, fdinfo: false });
    assert.deepEqual(G.sources({ nvidia: "/x", smi: true, cards: 2 }), { pmon: true, fdinfo: true });
    assert.deepEqual(G.sources({ nvidia: "/x", smi: false, cards: 1 }), { pmon: false, fdinfo: true });
    assert.deepEqual(G.sources({ nvidia: "", amd: "/y", smi: false, cards: 1 }), { pmon: false, fdinfo: true });
    assert.deepEqual(G.together({ 1: { gpu: 5, vram: 10 } }, { 1: { gpu: null, vram: 3 }, 2: { gpu: 1, vram: null } }), { 1: { gpu: 5, vram: 13 }, 2: { gpu: 1, vram: null } });
    assert.equal(G.has({ 1: { gpu: null, vram: 3 } }, "gpu"), false);
    assert.equal(G.has({ 1: { gpu: null, vram: 3 } }, "vram"), true);
});

test("seen / missing: one idle round does not hide a column; a card is called silent only after half a minute", () => {
    let k = G.seen({ gpu: false, vram: false }, { 1: { gpu: 5, vram: 3 } });
    k = G.seen(k, { 1: { gpu: null, vram: 3 } });
    assert.deepEqual(k, { gpu: true, vram: true });
    assert.equal(G.missing(k, 99), "");
    assert.equal(G.missing({ gpu: false, vram: true }, 9), "");
    assert.equal(G.missing({ gpu: false, vram: true }, 10), "percent");
    assert.equal(G.missing({ gpu: false, vram: false }, 10), "all");
});

test("fdinfo: a card that nvidia-smi already reports is not counted a second time", () => {
    const text = "#gpu 1\n" + fd(9, 3, { driver: "nvidia-drm", "client-id": 1, pdev: "a", "memory-vram": "32 MiB" }) + "\n" + fd(9, 4, { driver: "amdgpu", "client-id": 1, pdev: "b", "memory-vram": "8 MiB" });
    const one = { 9: { gpu: 5, vram: 32 * 1048576 } };
    assert.equal(G.together(one, G.fromFdinfo(null, G.fdinfo(text, true)))[9].vram, 40 * 1048576);
    assert.equal(G.fromFdinfo(null, G.fdinfo(text, false))[9].vram, 40 * 1048576);
});
