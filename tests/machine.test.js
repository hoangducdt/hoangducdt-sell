const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../lib/machine.js");

const OUT = [
    "os\tCachyOS",
    "kernel\t7.3.8-1-cachyos",
    "cpu\t AMD Ryzen 7 5800X   8-Core Processor ",
    "threads\t16",
    "mem\t32768000",
    'gpu\t08:00.0 "VGA compatible controller" "NVIDIA Corporation" "GA106 [GeForce RTX 3060 Lite Hash Rate]" -ra1 -p00 "Micro-Star" "Device 397d"',
    'gpu\t0b:00.0 "Display controller" "Advanced Micro Devices, Inc. [AMD/ATI]" "Raphael" -rc1 "x" "y"',
    "vendor\tASUS",
    "product\tSystem Product Name",
    "bvendor\tASUSTeK COMPUTER INC.",
    "board\tROG STRIX B550-XE GAMING WIFI",
    "host\tcachyos-x",
    "niri\tniri 26.04 (8ed0da4)",
    "qs\tQuickshell 0.3.2 (revision 341378af, distributed by Arch Linux)",
    "uptime\t3600.52",
    "junk line"
].join("\n");

test("parseInfo: each field, the GPUs by their marketing names, memory in bytes", () => {
    const i = M.parseInfo(OUT);
    assert.equal(i.os, "CachyOS");
    assert.equal(i.kernel, "7.3.8-1-cachyos");
    assert.equal(i.cpu, "AMD Ryzen 7 5800X 8-Core Processor");
    assert.equal(i.threads, 16);
    assert.equal(i.memBytes, 32768000 * 1024);
    assert.deepEqual(i.gpus, ["NVIDIA GeForce RTX 3060 Lite Hash Rate", "AMD/ATI Raphael"]);
    assert.equal(i.model, "ASUSTeK COMPUTER INC. ROG STRIX B550-XE GAMING WIFI");   // a placeholder product name → the board
    assert.equal(i.host, "cachyos-x");
    assert.equal(i.niri, "26.04");
    assert.equal(i.quickshell, "0.3.2");
    assert.equal(i.uptimeSec, 3600);
});

test("model: vendor + product when the product is real; nothing known → empty", () => {
    assert.equal(M.model("LENOVO", "ThinkPad T14 Gen 3", "", ""), "LENOVO ThinkPad T14 Gen 3");
    assert.equal(M.model("Dell Inc.", "XPS 13 9310", "", ""), "Dell Inc. XPS 13 9310");
    assert.equal(M.model("To Be Filled By O.E.M.", "To Be Filled By O.E.M.", "ASRock", "B450M Pro4"), "ASRock B450M Pro4");
    assert.equal(M.model("", "", "", ""), "");
    assert.equal(M.parseInfo("").gpus.length, 0);
});

test("validHostname: letters, digits, - in dot-separated labels, at most 64; the rest refused", () => {
    assert.equal(M.validHostname("  my-pc "), "my-pc");
    assert.equal(M.validHostname("box.lan"), "box.lan");
    for (const h of ["", "-pc", "pc-", "a..b", "a b", "máy", "a;rm", "x".repeat(65), "a".repeat(64) + ".b"]) assert.equal(M.validHostname(h), null, h);
    assert.deepEqual(M.hostnameArgv("my-pc"), ["hostnamectl", "hostname", "my-pc"]);
    assert.equal(M.hostnameArgv("bad name"), null);
});

test("report: the lines to paste in a bug report", () => {
    const r = M.report(M.parseInfo(OUT));
    assert.match(r, /^OS: CachyOS$/m);
    assert.match(r, /^Kernel: 7\.3\.8-1-cachyos$/m);
    assert.match(r, /^GPU: NVIDIA GeForce RTX 3060 Lite Hash Rate, AMD\/ATI Raphael$/m);
    assert.match(r, /^niri: 26\.04 · Quickshell: 0\.3\.2$/m);
});
