const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const P = require("../lib/proc.js");

test("rerun: asked while running → one more run after it ends, however many asks (audit 3 R1#5)", () => {
    let st = { running: false, again: false }, runs = 0;
    const ask = () => { const r = P.ask(st.running, st.again); st.again = r.again; if (r.start) { st.running = true; runs++; } };
    const end = () => { st.running = false; const r = P.ended(st.again); st.again = r.again; if (r.start) { st.running = true; runs++; } };
    ask(); assert.equal(runs, 1);
    ask(); ask(); assert.equal(runs, 1);          // still running: remembered, not started twice
    end(); assert.equal(runs, 2); assert.equal(st.running, true);
    end(); assert.equal(runs, 2); assert.equal(st.running, false);   // nothing asked meanwhile: stops
});

test("refreshes that can be asked while running use RerunProcess.rerun() (screens, network, time, presets, boot splash, login theme)", () => {
    const root = path.join(__dirname, "..");
    const want = { "config/Config.qml": ["outputsProc"], "services/Network.qml": ["devProc", "radioProc", "knownProc", "wifiProc"],
                   "services/SysTime.qml": ["show"], "services/Presets.qml": ["lister"], "services/BootSplash.qml": ["lister"],
                   "services/LoginTheme.qml": ["status"] };
    for (const [f, ids] of Object.entries(want)) {
        const src = fs.readFileSync(path.join(root, f), "utf8");
        for (const id of ids) {
            assert.match(src, new RegExp(`RerunProcess \\{\\s*\\n\\s*id: ${id}\\b`), `${f}: ${id} is a RerunProcess`);
            assert.doesNotMatch(src, new RegExp(`\\b${id}\\.running = true`), `${f}: ${id}.rerun(), not running = true`);
        }
    }
});
