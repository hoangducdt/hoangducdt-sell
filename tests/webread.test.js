// 4.7 LOW (R2#9): /web reads a page for the AI; it must not reach the machine itself or the LAN
// (a page that redirects to http://localhost:… would put a local service's answer in the chat)
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const script = path.join(__dirname, "../scripts/web-read.py");

test("web-read refuses loopback, private, link-local addresses (before connecting)", () => {
    for (const url of ["http://127.0.0.1:9/", "http://localhost:9/", "http://[::1]:9/", "http://192.168.1.1/",
                       "http://10.0.0.1/", "http://169.254.169.254/latest/", "http://0.0.0.0:9/", "file:///etc/passwd"]) {
        const r = spawnSync("python3", ["-I", script, url], { encoding: "utf8", timeout: 10000 });
        assert.equal(r.status, 3, url + " → " + r.stderr);
        assert.match(r.stderr, /blocked/, url);
        assert.equal(r.stdout, "", url);
    }
});

test("Ai.fetchWeb runs scripts/web-read.py (not an inline urlopen)", () => {
    const qml = require("node:fs").readFileSync(path.join(__dirname, "../services/Ai.qml"), "utf8");
    assert.doesNotMatch(qml, /urllib\.request\.urlopen/);
    assert.match(qml, /web-read\.py/);
});
